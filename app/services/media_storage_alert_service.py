"""Admin-only storage warnings and independent, retryable failure emails."""

import json
import uuid
from datetime import UTC, datetime, timedelta

import structlog
from starlette.responses import Response

from app.config import get_settings
from app.database import DbConnection, get_db
from app.email.providers import EmailProvider, PermanentEmailError, get_email_provider

logger = structlog.get_logger(__name__)
WARNING_HEADER = "X-Media-Storage-Warning"
MAX_ATTEMPTS = 5
LEASE_SECONDS = 300


def operation_id(media_kind: str, owner_slug: str, media_id: str) -> str:
    return f"{media_kind}:{owner_slug}:{media_id}"


def _warning(operation: str, failure_code: str, status: str) -> dict[str, str]:
    notification = (
        "unconfigured"
        if status == "unconfigured"
        else "failed"
        if status == "failed_permanent"
        else "sent"
        if status == "sent"
        else "unavailable"
        if status == "unavailable"
        else "queued"
    )
    return {
        "operation_id": operation,
        "code": failure_code,
        "notification_status": notification,
    }


def queue_fallback_alert(
    conn: DbConnection,
    *,
    media_kind: str,
    owner_slug: str,
    media_id: str,
    failure_code: str | None,
) -> dict[str, str] | None:
    """Use a savepoint: notification problems must not abort the media save."""
    if failure_code is None:
        return None
    operation = operation_id(media_kind, owner_slug, media_id)
    recipient = str(get_settings().admin_notification_email)
    status = "queued" if recipient else "unconfigured"
    try:
        with conn.transaction():
            conn.execute(
                """
                INSERT INTO media_storage_alerts
                    (operation_id, media_kind, owner_slug, media_id,
                     failure_code, recipient, status)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                ON CONFLICT (operation_id) DO NOTHING
                """,
                (operation, media_kind, owner_slug, media_id, failure_code, recipient, status),
            )
            row = conn.execute(
                "SELECT status FROM media_storage_alerts WHERE operation_id = %s",
                (operation,),
            ).fetchone()
        return _warning(operation, failure_code, row["status"] if row else status)
    except Exception as exc:
        logger.warning(
            "media_storage_alert_queue_failed",
            operation_id=operation,
            error_type=type(exc).__name__,
        )
        return _warning(operation, failure_code, "unavailable")


def apply_warning_header(response: Response, warning: dict | None) -> None:
    if warning:
        response.headers[WARNING_HEADER] = json.dumps(warning, separators=(",", ":"))


def record_failed_save_alert(media_kind: str, owner_slug: str, media_id: str) -> dict | None:
    """A complete save failure also deserves an email, without masking its error."""
    try:
        with get_db() as conn:
            return queue_fallback_alert(
                conn,
                media_kind=media_kind,
                owner_slug=owner_slug,
                media_id=media_id,
                failure_code="r2_and_local_save_failed",
            )
    except Exception as exc:
        logger.warning("media_failed_save_alert_unavailable", error_type=type(exc).__name__)
        return None


def video_warning(video: dict) -> dict[str, str] | None:
    if video["status"] not in ("ready", "failed"):
        return None
    if video["status"] == "ready" and not (video.get("video_url") or "").startswith("/static/"):
        return None
    operation = operation_id("video", video["product_id"], video["id"])
    try:
        with get_db() as conn:
            row = conn.execute(
                "SELECT failure_code, status FROM media_storage_alerts WHERE operation_id = %s",
                (operation,),
            ).fetchone()
        if row:
            return _warning(operation, row["failure_code"], row["status"])
    except Exception as exc:
        logger.warning("media_storage_warning_read_failed", error_type=type(exc).__name__)
    if video["status"] == "failed":
        return None
    # Also cover a successful local save whose alert could not be recorded.
    # A legacy local video has no confirmed cloud-failure record: keep copy generic.
    return _warning(operation, "media_saved_locally", "unavailable")


def _claim_one() -> dict | None:
    now = datetime.now(UTC)
    recipient = str(get_settings().admin_notification_email)
    with get_db() as conn:
        # Expired final claims must become terminal rather than retry forever.
        conn.execute(
            """UPDATE media_storage_alerts SET status = 'failed_permanent', claim_token = NULL
            WHERE status = 'sending' AND lease_expires_at <= %s AND attempts >= %s""",
            (now, MAX_ATTEMPTS),
        )
        row = conn.execute(
            """
            SELECT * FROM media_storage_alerts
            WHERE attempts < %s AND (
                (status IN ('queued', 'retry')
                 AND (next_attempt_at IS NULL OR next_attempt_at <= %s))
                OR (status = 'sending' AND lease_expires_at <= %s)
                OR (status = 'unconfigured' AND %s <> '')
            )
            ORDER BY created_at, operation_id FOR UPDATE SKIP LOCKED LIMIT 1
            """,
            (MAX_ATTEMPTS, now, now, recipient),
        ).fetchone()
        if row is None:
            return None
        return conn.execute(
            """
            UPDATE media_storage_alerts
            SET status = 'sending', attempts = attempts + 1, claim_token = %s,
                lease_expires_at = %s,
                recipient = CASE WHEN recipient = '' THEN %s ELSE recipient END,
                updated_at = %s
            WHERE operation_id = %s RETURNING *
            """,
            (
                uuid.uuid4().hex,
                now + timedelta(seconds=LEASE_SECONDS),
                recipient,
                now,
                row["operation_id"],
            ),
        ).fetchone()


def _finish(row: dict, status: str, error_type: str | None = None) -> None:
    now = datetime.now(UTC)
    next_attempt = (
        now + timedelta(seconds=30 * 2 ** (row["attempts"] - 1)) if status == "retry" else None
    )
    with get_db() as conn:
        conn.execute(
            """
            UPDATE media_storage_alerts SET status = %s, last_error = %s, next_attempt_at = %s,
                lease_expires_at = NULL, claim_token = NULL, sent_at = %s, updated_at = %s
            WHERE operation_id = %s AND claim_token = %s AND status = 'sending'
            """,
            (
                status,
                error_type,
                next_attempt,
                now if status == "sent" else None,
                now,
                row["operation_id"],
                row["claim_token"],
            ),
        )


def drain_media_storage_alerts(*, provider: EmailProvider | None = None, limit: int = 50) -> int:
    """Send independently of upload requests, with bounded retries and leases."""
    processed = 0
    try:
        sender = provider or get_email_provider(get_settings())
        for _ in range(limit):
            row = _claim_one()
            if row is None:
                break
            processed += 1
            try:
                with get_db() as conn:
                    suppressed = conn.execute(
                        "SELECT 1 FROM suppressed_emails WHERE email = %s", (row["recipient"],)
                    ).fetchone()
                if suppressed:
                    _finish(row, "failed_permanent", "recipient_suppressed")
                    continue
                saved = row["failure_code"] != "r2_and_local_save_failed"
                sender.send(
                    to=row["recipient"],
                    subject="Atelier Marie: media storage failure",
                    body=(
                        f"The {row['media_kind']} for {row['owner_slug']} "
                        + (
                            "was saved locally.\n"
                            if saved
                            else "could not be saved to cloud or local storage.\n"
                        )
                        + f"Cloud storage failure: {row['failure_code']}.\n"
                        f"Upload reference: {row['media_id']}.\n"
                        + (
                            "Local fallback succeeded. "
                            if saved
                            else "Check local storage as well. "
                        )
                        + "Check the R2 configuration/service."
                    ),
                    tags=["media_storage_failure"],
                )
            except Exception as exc:
                terminal = isinstance(exc, PermanentEmailError) or row["attempts"] >= MAX_ATTEMPTS
                _finish(row, "failed_permanent" if terminal else "retry", type(exc).__name__)
            else:
                _finish(row, "sent")
    except Exception as exc:
        logger.warning("media_storage_alert_drain_failed", error_type=type(exc).__name__)
    return processed
