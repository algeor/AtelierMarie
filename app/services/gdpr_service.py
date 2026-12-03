"""Conservative customer erasure with atomic Postgres progress and analytics retry.

Financial evidence remains retained and flagged until its policy is confirmed.
Legacy email/analytics helpers remain available for existing callers.
"""

import hmac
import json

import structlog
from psycopg.types.json import Jsonb

from app.constants import GDPR_ERASED_EMAIL
from app.database import DbConnection, get_db, require_row
from app.models.admin import ErasureCounts, ErasureRequest, ErasureResult
from app.services import analytics_service

logger = structlog.get_logger(__name__)

# Placeholder written over an erased recipient (keeps the row for audit shape).
_ERASED_PLACEHOLDER = GDPR_ERASED_EMAIL


def anonymize_order_emails(order_id: str, conn: DbConnection | None = None) -> int:
    """Scrub recipient addresses on all order_emails rows for an order.

    Returns the number of rows updated. Preserves row/audit structure (status,
    event, timestamps) — only the PII (recipient) is removed.
    """

    def _run(c: DbConnection) -> int:
        cursor = c.execute(
            "UPDATE order_emails SET recipient = %s WHERE order_id = %s AND recipient != %s",
            (_ERASED_PLACEHOLDER, order_id, _ERASED_PLACEHOLDER),
        )
        return cursor.rowcount

    if conn is not None:
        return _run(conn)
    with get_db() as owned:
        count = _run(owned)
    logger.info("order_emails_anonymized", order_id=order_id, rows=count)
    return count


def age_out_suppressed_emails(older_than_days: int = 365) -> int:
    """Delete suppressed_emails rows older than `older_than_days`.

    Suppression protects deliverability, but a permanently-retained address list
    is itself PII; aging it out bounds retention. Returns rows deleted.
    """
    with get_db() as conn:
        cursor = conn.execute(
            "DELETE FROM suppressed_emails "
            "WHERE suppressed_at < CURRENT_TIMESTAMP - make_interval(days => %s)",
            (int(older_than_days),),
        )
        count = cursor.rowcount
    logger.info("suppressed_emails_aged_out", rows=count, older_than_days=older_than_days)
    return count


def anonymize_analytics_subject(
    *,
    session_ids: list[str] | None = None,
    user_ids: list[str] | None = None,
    order_ids: list[str] | None = None,
) -> int:
    """Pseudonymize analytics events linked to an erasure subject."""
    count = analytics_service.anonymize_subject(
        session_ids=session_ids,
        user_ids=user_ids,
        order_ids=order_ids,
    )
    logger.info(
        "analytics_subject_anonymized",
        rows=count,
        session_count=len(session_ids or []),
        user_count=len(user_ids or []),
        order_count=len(order_ids or []),
    )
    return count


# Financial records/identity remain retained until the accountant settles policy.
# This workflow never deletes orders or triggers fulfilment/refund/stock actions.
_ERASURE_LOCK_KEY = 0x41544D5F47445052


class ErasureConflictError(Exception):
    def __init__(self, result: "ErasureResult") -> None:
        self.result = result
        super().__init__("Erasure scope requires review")


def _request_fingerprint(request: "ErasureRequest") -> str:
    import hashlib
    import hmac

    from app.config import get_settings

    key = hmac.digest(get_settings().jwt_secret.encode(), b"gdpr-idempotency-v1", "sha256")
    payload = json.dumps(
        {
            "email": str(request.email).lower() if request.email else None,
            "user_id": request.user_id,
            "session_ids": request.session_ids,
        },
        sort_keys=True,
    ).encode()
    return hmac.new(key, payload, hashlib.sha256).hexdigest()


def _rows(conn: DbConnection, query: str, params: tuple = ()) -> list[dict]:
    return conn.execute(query, params).fetchall()


def _count(conn: DbConnection, query: str, params: tuple = ()) -> int:
    return int(require_row(conn.execute(query, params).fetchone())["n"])


def _resolve_subject(
    conn: DbConnection, request: "ErasureRequest"
) -> tuple[dict, "ErasureResult", list[str]]:
    email = str(request.email).lower() if request.email else None
    users = _rows(
        conn, "SELECT * FROM users WHERE id = %s OR lower(email) = %s", (request.user_id, email)
    )
    result = ErasureResult(status="preview")
    if len(users) > 1:
        result.conflicts.append("multiple_accounts_match")
    if (
        request.user_id
        and email
        and (
            len(users) != 1
            or users[0]["id"] != request.user_id
            or users[0]["email"].lower() != email
        )
    ):
        result.conflicts.append("email_user_id_mismatch")
    if any(user["is_admin"] for user in users):
        result.conflicts.append("admin_account_protected")
    user_ids = sorted({user["id"] for user in users})
    emails = sorted({value for value in [email, *(u["email"].lower() for u in users)] if value})
    orders = _rows(
        conn,
        "SELECT * FROM orders WHERE user_id = ANY(%s) OR lower(customer_email) = ANY(%s)",
        (user_ids, emails),
    )
    if any(o["user_id"] and o["user_id"] not in user_ids for o in orders):
        result.conflicts.append("order_belongs_to_other_account")
    if any(
        o["customer_email"].lower() not in emails and o["customer_email"] != GDPR_ERASED_EMAIL
        for o in orders
    ):
        result.conflicts.append("order_contact_identity_differs")
    sessions = _rows(conn, "SELECT id FROM sessions WHERE user_id = ANY(%s)", (user_ids,))
    comments = _rows(conn, "SELECT session_id FROM comments WHERE user_id = ANY(%s)", (user_ids,))
    attributed = {s["id"] for s in sessions} | {o["session_id"] for o in orders}
    attributed |= {c["session_id"] for c in comments}
    attributed = {sid for sid in attributed if not sid.startswith("erased-order-")}
    if set(request.session_ids) - attributed:
        result.conflicts.append("supporting_session_not_attributable")
    session_ids = sorted(attributed)
    linked_sessions = _rows(conn, "SELECT user_id FROM sessions WHERE id = ANY(%s)", (session_ids,))
    if any(s["user_id"] and s["user_id"] not in user_ids for s in linked_sessions):
        result.conflicts.append("shared_session_account")
    session_orders = _rows(conn, "SELECT * FROM orders WHERE session_id = ANY(%s)", (session_ids,))
    if any(
        o["customer_email"].lower() not in emails or (o["user_id"] and o["user_id"] not in user_ids)
        for o in session_orders
    ):
        result.conflicts.append("shared_session_customer")
    if _count(
        conn,
        "SELECT COUNT(*) AS n FROM comments WHERE session_id = ANY(%s) "
        "AND user_id IS NOT NULL AND NOT (user_id = ANY(%s))",
        (session_ids, user_ids),
    ):
        result.conflicts.append("shared_session_comment_author")
    order_ids = sorted({o["id"] for o in orders})
    billing_candidates = 0
    if emails:
        billing_candidates = _count(
            conn,
            "SELECT COUNT(*) AS n FROM orders WHERE invoice_profile_json IS NOT NULL "
            "AND lower(invoice_profile_json::jsonb ->> 'invoice_email') = ANY(%s) "
            "AND NOT (id = ANY(%s))",
            (emails, order_ids),
        )
        if billing_candidates:
            result.conflicts.append("billing_contact_requires_identity_review")
    contact_ids = [
        row["id"]
        for row in _rows(
            conn, "SELECT id FROM contact_messages WHERE lower(email) = ANY(%s)", (emails,)
        )
    ]
    scope = {
        "version": 1,
        "user_ids": user_ids,
        "session_ids": session_ids,
        "order_ids": order_ids,
        "contact_ids": contact_ids,
    }
    if len(order_ids) + len(session_ids) > 2000:
        result.conflicts.append("scope_exceeds_safe_batch_limit")
    active = any(
        o["status"] not in {"delivered", "returned", "cancelled"}
        or o["payment_status"] in {"review_required", "refund_pending", "dispute_open"}
        or (o["payment_status"] == "pending" and o["status"] != "cancelled")
        for o in orders
    )
    active |= bool(
        _count(
            conn,
            "SELECT COUNT(*) AS n FROM order_returns WHERE order_id = ANY(%s) "
            "AND (status != 'closed' OR courier_claim_status = 'filed')",
            (order_ids,),
        )
    )
    active |= bool(
        _count(
            conn,
            "SELECT COUNT(*) AS n FROM payment_refunds "
            "WHERE order_id = ANY(%s) AND status = 'pending'",
            (order_ids,),
        )
    )
    active |= bool(
        _count(
            conn,
            "SELECT COUNT(*) AS n FROM orders o WHERE o.id = ANY(%s) "
            "AND o.payment_method = 'cod' "
            "AND (o.status = 'delivered' OR o.collected_at IS NOT NULL) "
            "AND NOT EXISTS (SELECT 1 FROM cod_settlements cs WHERE cs.order_id = o.id "
            "AND cs.mismatch_review = 0)",
            (order_ids,),
        )
    )
    if active:
        result.conflicts.append("active_delivery_return_refund_dispute_or_settlement")
    if _count(
        conn,
        "SELECT COUNT(*) AS n FROM order_email_send_claims "
        "WHERE order_id = ANY(%s) AND status = 'in_flight'",
        (order_ids,),
    ):
        result.conflicts.append("notification_in_flight")
    if _count(
        conn,
        "SELECT COUNT(*) AS n FROM contact_messages "
        "WHERE id = ANY(%s) AND email_status = 'in_flight'",
        (contact_ids,),
    ):
        result.conflicts.append("contact_forwarding_in_flight")
    _populate_counts(conn, scope, emails, result)
    result.counts["billing_contact_candidates"] = ErasureCounts(
        matched=billing_candidates, retained=billing_candidates
    )
    if order_ids:
        result.retained_reasons.append("financial_identity_and_evidence_policy_unconfirmed")
        result.manual_follow_up.extend(
            [
                "review_invoices_financial_payloads_and_accepted_export_copies",
                "review_email_provider_courier_payment_and_accountant_copies",
            ]
        )
    if contact_ids:
        result.manual_follow_up.append("review_forwarded_contact_messages_and_support_cases")
    if result.counts["suppressed_emails"].matched:
        result.retained_reasons.append("do_not_contact_suppression_policy_pending")
    result.conflicts = sorted(set(result.conflicts))
    if result.conflicts:
        for count in result.counts.values():
            count.blocked = count.matched
    return scope, result, emails


def _populate_counts(
    conn: DbConnection, scope: dict, emails: list[str], result: "ErasureResult"
) -> None:
    users, sessions, orders = scope["user_ids"], scope["session_ids"], scope["order_ids"]
    queries = {
        "users": ("id = ANY(%s)", (users,)),
        "sessions": ("id = ANY(%s)", (sessions,)),
        "comments": ("user_id = ANY(%s) OR session_id = ANY(%s)", (users, sessions)),
        "contact_messages": ("id = ANY(%s)", (scope["contact_ids"],)),
        "user_saved_products": ("user_id = ANY(%s)", (users,)),
        "cart_items": ("session_id = ANY(%s)", (sessions,)),
        "analytics_consents": ("session_id = ANY(%s)", (sessions,)),
        "reactions": ("session_id = ANY(%s)", (sessions,)),
        "reaction_toggle_log": ("session_id = ANY(%s)", (sessions,)),
        "suppressed_emails": ("lower(email) = ANY(%s)", (emails,)),
        "payment_rate_limit_events": (
            "(scope = 'session' AND key = ANY(%s)) OR (scope = 'order' AND key = ANY(%s))",
            (sessions, orders),
        ),
        "expense_evidence": ("linked_order_id = ANY(%s)", (orders,)),
        "stripe_events": ("order_id = ANY(%s)", (orders,)),
        "accounting_documents": (
            "order_id = ANY(%s) OR refund_id IN "
            "(SELECT id FROM payment_refunds WHERE order_id = ANY(%s))",
            (orders, orders),
        ),
        "finance_audit_events": (
            "(target_type = 'order' AND target_id = ANY(%s)) OR "
            "(target_type IN ('refund','payment_refund') AND target_id IN "
            "(SELECT id FROM payment_refunds WHERE order_id = ANY(%s))) OR "
            "(target_type = 'accounting_document' AND target_id IN "
            "(SELECT id FROM accounting_documents WHERE order_id = ANY(%s)))",
            (orders, orders, orders),
        ),
        "finance_exceptions": ("target_type = 'order' AND target_id = ANY(%s)", (orders,)),
        "inventory_exceptions": (
            "(target_type = 'order' AND target_id = ANY(%s)) OR "
            "(source_type = 'order' AND source_id = ANY(%s))",
            (orders, orders),
        ),
        "finance_export_packages": (
            "period_id IN (SELECT finance_period_id FROM orders WHERE id = ANY(%s))",
            (orders,),
        ),
        "stripe_balance_transactions": (
            "payment_intent_id IN (SELECT stripe_payment_intent_id FROM payments "
            "WHERE order_id = ANY(%s)) OR provider_refund_id IN "
            "(SELECT provider_refund_id FROM payment_refunds WHERE order_id = ANY(%s))",
            (orders, orders),
        ),
    }
    for table in [
        "orders",
        "order_items",
        "order_emails",
        "order_email_send_claims",
        "payments",
        "payment_events",
        "payment_refunds",
        "order_courier_events",
        "order_returns",
        "order_return_events",
        "cod_settlements",
        "admin_alerts",
        "inventory_adjustments",
        "inventory_movements",
        "cogs_ledger",
    ]:
        queries[table] = ("id = ANY(%s)" if table == "orders" else "order_id = ANY(%s)", (orders,))
    for table, (where, params) in queries.items():
        # Identifiers are a fixed internal allowlist, never supplied by the caller.
        count = _count(conn, f"SELECT COUNT(*) AS n FROM {table} WHERE {where}", params)
        result.counts[table] = ErasureCounts(matched=count)
    deletable = {
        "comments",
        "contact_messages",
        "user_saved_products",
        "cart_items",
        "analytics_consents",
        "reactions",
        "reaction_toggle_log",
        "sessions",
        "payment_rate_limit_events",
    }
    for table, record_counts in result.counts.items():
        if table not in deletable and table != "users":
            record_counts.retained = record_counts.matched


def _lock_scope(conn: DbConnection, scope: dict) -> None:
    # Writers lock session first, then user/order, before capturing customer data.
    for session_id in scope["session_ids"]:
        conn.execute(
            "SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", ("gdpr-session:" + session_id,)
        )
    for table, key in [
        ("sessions", "session_ids"),
        ("users", "user_ids"),
        ("orders", "order_ids"),
        ("contact_messages", "contact_ids"),
    ]:
        conn.execute(
            f"SELECT id FROM {table} WHERE id = ANY(%s) ORDER BY id FOR UPDATE", (scope[key],)
        ).fetchall()
    if _count(
        conn,
        "SELECT COUNT(*) AS n FROM order_email_send_claims "
        "WHERE order_id = ANY(%s) AND status = 'in_flight'",
        (scope["order_ids"],),
    ):
        raise ErasureConflictError(
            ErasureResult(status="preview", conflicts=["notification_in_flight"])
        )
    if _count(
        conn,
        "SELECT COUNT(*) AS n FROM contact_messages "
        "WHERE id = ANY(%s) AND email_status = 'in_flight'",
        (scope["contact_ids"],),
    ):
        raise ErasureConflictError(
            ErasureResult(status="preview", conflicts=["contact_forwarding_in_flight"])
        )


def _scrub_courier_json(raw: str | None) -> str | None:
    if raw is None:
        return None
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise ValueError("courier payload must be a JSON object")
    # Known recipient containers/contact keys only; sender/shop and cost evidence survive.
    for key in [
        "receiver",
        "recipient",
        "receiverClient",
        "receiverAddress",
        "recipient_name",
        "recipient_phone",
        "phone",
        "email",
        "address",
        "pdfURL",
        "pdf_url",
        "label_url",
        "tracking_url",
    ]:
        value.pop(key, None)
    return json.dumps(value, ensure_ascii=False, sort_keys=True)


def _erase_local(
    conn: DbConnection, scope: dict, emails: list[str], result: "ErasureResult"
) -> None:
    users, sessions, orders = scope["user_ids"], scope["session_ids"], scope["order_ids"]
    deletions = {
        "comments": ("user_id = ANY(%s) OR session_id = ANY(%s)", (users, sessions)),
        "contact_messages": ("id = ANY(%s)", (scope["contact_ids"],)),
        "user_saved_products": ("user_id = ANY(%s)", (users,)),
        "cart_items": ("session_id = ANY(%s)", (sessions,)),
        "analytics_consents": ("session_id = ANY(%s)", (sessions,)),
        "reactions": ("session_id = ANY(%s)", (sessions,)),
        "reaction_toggle_log": ("session_id = ANY(%s)", (sessions,)),
        "payment_rate_limit_events": (
            "(scope = 'session' AND key = ANY(%s)) OR (scope = 'order' AND key = ANY(%s))",
            (sessions, orders),
        ),
        "sessions": ("id = ANY(%s)", (sessions,)),
    }
    for table, (where, params) in deletions.items():
        result.counts[table].deleted = conn.execute(
            f"DELETE FROM {table} WHERE {where}", params
        ).rowcount
    result.counts["users"].changed = conn.execute(
        "UPDATE users SET email = 'erased-' || id || '@invalid', google_id = 'erased-' || id, "
        "name = NULL, avatar_url = NULL, last_login_at = NULL WHERE id = ANY(%s) AND "
        "(email IS DISTINCT FROM 'erased-' || id || '@invalid' "
        "OR google_id IS DISTINCT FROM 'erased-' || id OR name IS NOT NULL "
        "OR avatar_url IS NOT NULL OR last_login_at IS NOT NULL)",
        (users,),
    ).rowcount
    result.counts["orders"].changed = conn.execute(
        "UPDATE orders SET customer_email = %s, customer_name = NULL, delivery_details = NULL, "
        "notes = NULL, user_id = NULL, session_id = 'erased-order-' || id, "
        "payment_return_token = NULL, analytics_consent = 0, tracking_url = NULL, "
        "label_url = NULL, courier_label_url = NULL, courier_last_error = NULL, "
        "courier_poll_lease_token = NULL, courier_poll_lease_expires_at = NULL, "
        "courier_next_poll_at = NULL WHERE id = ANY(%s) AND "
        "(customer_email IS DISTINCT FROM %s OR customer_name IS NOT NULL "
        "OR delivery_details IS NOT NULL OR notes IS NOT NULL OR user_id IS NOT NULL "
        "OR payment_return_token IS NOT NULL OR tracking_url IS NOT NULL "
        "OR courier_label_url IS NOT NULL OR label_url IS NOT NULL "
        "OR courier_last_error IS NOT NULL)",
        (GDPR_ERASED_EMAIL, orders, GDPR_ERASED_EMAIL),
    ).rowcount
    result.counts["order_emails"].changed = conn.execute(
        "UPDATE order_emails SET recipient = CASE WHEN lower(recipient) = ANY(%s) "
        "THEN %s ELSE recipient END, reason = CASE WHEN status = 'sent' THEN reason ELSE NULL END, "
        "status = CASE WHEN status IN ('queued','failed') "
        "THEN 'skipped_suppressed' ELSE status END, "
        "next_attempt_at = NULL WHERE order_id = ANY(%s) AND "
        "(lower(recipient) = ANY(%s) OR status IN ('queued','failed') OR "
        "(reason IS NOT NULL AND status != 'sent'))",
        (emails, GDPR_ERASED_EMAIL, orders, emails),
    ).rowcount
    result.counts["payments"].changed = conn.execute(
        "UPDATE payments SET provider_details = NULL WHERE order_id = ANY(%s) "
        "AND provider_details IS NOT NULL",
        (orders,),
    ).rowcount
    for row in _rows(
        conn,
        "SELECT id,request_json,response_json,error_json FROM order_courier_events "
        "WHERE order_id = ANY(%s)",
        (orders,),
    ):
        request_json = _scrub_courier_json(row["request_json"])
        response_json = _scrub_courier_json(row["response_json"])
        if (request_json, response_json, None) != (
            row["request_json"],
            row["response_json"],
            row["error_json"],
        ):
            conn.execute(
                "UPDATE order_courier_events SET request_json=%s,response_json=%s, "
                "error_json=NULL WHERE id=%s",
                (request_json, response_json, row["id"]),
            )
            result.counts["order_courier_events"].changed += 1
    # Financial/audit free text may be evidence: retained and flagged, not guessed away.
    result.status = "local_committed"


def erase_data_subject(
    request: "ErasureRequest", *, actor_user_id: str | None = None
) -> "ErasureResult":
    fingerprint = _request_fingerprint(request)
    operation_id = str(request.operation_id) if request.operation_id else None
    with get_db() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(%s)", (_ERASURE_LOCK_KEY,))
        existing = (
            conn.execute(
                "SELECT * FROM gdpr_erasure_operations WHERE id = %s FOR UPDATE", (operation_id,)
            ).fetchone()
            if operation_id
            else None
        )
        if existing:
            if not hmac.compare_digest(existing["request_fingerprint"], fingerprint):
                raise ErasureConflictError(
                    ErasureResult(status="preview", conflicts=["operation_id_request_mismatch"])
                )
            result = ErasureResult.model_validate(existing["result_json"])
            if request.mode == "preview":
                result.repeated = True
                return result
        else:
            scope, result, emails = _resolve_subject(conn, request)
            if request.mode == "execute":
                if result.conflicts:
                    raise ErasureConflictError(result)
                _lock_scope(conn, scope)
                # Re-evaluate after locking, including new active cases and identity changes.
                current_scope, current_result, current_emails = _resolve_subject(conn, request)
                if current_scope != scope or current_result.conflicts:
                    current_result.conflicts.append("scope_changed_retry_preview")
                    raise ErasureConflictError(current_result)
                result, emails = current_result, current_emails
            analytics_counts = analytics_service.subject_event_counts(
                session_ids=scope["session_ids"],
                user_ids=scope["user_ids"],
                order_ids=scope["order_ids"],
            )
            for table, key in [
                ("analytics_events", "logical"),
                ("analytics_jsonl", "jsonl"),
                ("analytics_duckdb", "duckdb"),
            ]:
                result.counts[table] = ErasureCounts(
                    matched=analytics_counts[key],
                    blocked=analytics_counts[key] if result.conflicts else 0,
                    pending=analytics_counts[key] if request.mode == "execute" else 0,
                )
            result.operation_id = operation_id
            if request.mode == "preview":
                return result
            _erase_local(conn, scope, emails, result)
            conn.execute(
                "INSERT INTO gdpr_erasure_operations "
                "(id,request_fingerprint,scope_json,result_json,status,actor_user_id,actor_type) "
                "VALUES (%s,%s,%s,%s,%s,%s,%s)",
                (
                    operation_id,
                    fingerprint,
                    Jsonb(scope),
                    Jsonb(result.model_dump()),
                    result.status,
                    actor_user_id,
                    "admin_user" if actor_user_id else "api_key",
                ),
            )
    # Postgres has committed. Filesystem/DuckDB failure is durable pending work.
    assert operation_id is not None
    return _finish_operation(operation_id, repeated=bool(existing))


def _finish_operation(operation_id: str, *, repeated: bool = False) -> "ErasureResult":
    with get_db() as conn:
        row = require_row(
            conn.execute(
                "SELECT * FROM gdpr_erasure_operations WHERE id = %s FOR UPDATE", (operation_id,)
            ).fetchone(),
            "Erasure operation is missing",
        )
        result = ErasureResult.model_validate(row["result_json"])
        if row["analytics_complete"]:
            result.repeated = repeated
            return result
        scope = row["scope_json"]
        try:
            removed = analytics_service.delete_subject_events(
                session_ids=scope["session_ids"],
                user_ids=scope["user_ids"],
                order_ids=scope["order_ids"],
            )
            for table, key in [
                ("analytics_events", "logical"),
                ("analytics_jsonl", "jsonl"),
                ("analytics_duckdb", "duckdb"),
            ]:
                result.counts[table].deleted = max(result.counts[table].matched, removed[key])
                result.counts[table].pending = 0
            result.analytics_complete = True
            result.status = (
                "review_required"
                if (result.retained_reasons or result.manual_follow_up)
                else "complete"
            )
        except Exception as exc:  # Files are outside the transaction; preserve retry targets.
            result.status = "retry_required"
            logger.warning(
                "gdpr_analytics_retry_required",
                operation_id=operation_id,
                error_type=type(exc).__name__,
            )
        conn.execute(
            "UPDATE gdpr_erasure_operations SET result_json=%s,status=%s, "
            "analytics_complete=%s,updated_at=CURRENT_TIMESTAMP WHERE id=%s",
            (Jsonb(result.model_dump()), result.status, result.analytics_complete, operation_id),
        )
        result.repeated = repeated
        return result


def retry_pending_erasures(batch_size: int = 20) -> int:
    with get_db() as conn:
        ids = [
            r["id"]
            for r in _rows(
                conn,
                "SELECT id FROM gdpr_erasure_operations "
                "WHERE analytics_complete = false ORDER BY updated_at,id LIMIT %s",
                (batch_size,),
            )
        ]
    completed = 0
    for operation_id in ids:
        try:
            completed += int(_finish_operation(operation_id).analytics_complete)
        except Exception:
            logger.warning("gdpr_operation_retry_failed", operation_id=operation_id)
    return completed


def cleanup_payment_rate_limits() -> int:
    with get_db() as conn:
        return conn.execute(
            "DELETE FROM payment_rate_limit_events "
            "WHERE created_at < CURRENT_TIMESTAMP - INTERVAL '2 days'"
        ).rowcount
