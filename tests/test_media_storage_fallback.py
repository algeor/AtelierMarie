"""Local media durability and independent admin failure-email delivery."""

import io
import os
from pathlib import Path

import psycopg
import pytest
from PIL import Image

from app.config import get_settings
from app.database import get_db
from app.email.providers import PermanentEmailError, TransientEmailError
from app.services import local_media_service, product_image_service, product_service
from app.services import media_storage_alert_service as alerts


@pytest.fixture()
def storage_settings(db, monkeypatch, tmp_path):
    settings = get_settings()
    monkeypatch.setattr(settings, "static_file_path", str(tmp_path / "static"))
    monkeypatch.setattr(settings, "admin_notification_email", "admin@example.com")
    return settings


class FakeEmail:
    def __init__(self):
        self.messages = []
        self.error = None

    def send(self, **message):
        if self.error:
            raise self.error
        self.messages.append(message)


def _queue():
    with get_db() as conn:
        return alerts.queue_fallback_alert(
            conn,
            media_kind="image",
            owner_slug="storage-product",
            media_id="a" * 32,
            failure_code="r2_upload_failed",
        )


def _alert():
    with get_db() as conn:
        return conn.execute("SELECT * FROM media_storage_alerts").fetchone()


def _photo():
    data = io.BytesIO()
    Image.new("RGB", (40, 40), color="white").save(data, format="JPEG")
    return data.getvalue()


def test_local_save_is_complete_and_idempotent(storage_settings):
    variants = {"image.webp": b"main", "image_thumb.webp": b"thumb", "image_zoom.webp": b"zoom"}
    urls = local_media_service.save_variants(variants)
    assert local_media_service.save_variants(variants) == urls
    for filename, data in variants.items():
        assert local_media_service.existing_url(filename) == urls[filename]
        from pathlib import Path

        assert (
            Path(storage_settings.static_file_path) / "products" / filename
        ).read_bytes() == data


def test_failed_publish_removes_only_this_attempts_files(storage_settings, monkeypatch):
    from pathlib import Path

    root = Path(storage_settings.static_file_path) / "products"
    root.mkdir(parents=True)
    previous = root / "previous.webp"
    previous.write_bytes(b"existing media")
    real_link = os.link
    links = 0

    def fail_second_link(source, target):
        nonlocal links
        links += 1
        if links == 2:
            raise OSError("injected disk failure")
        return real_link(source, target)

    monkeypatch.setattr(local_media_service.os, "link", fail_second_link)
    with pytest.raises(local_media_service.LocalMediaError):
        local_media_service.save_variants({"new.webp": b"main", "new_thumb.webp": b"thumb"})
    assert list(root.iterdir()) == [previous]
    assert previous.read_bytes() == b"existing media"


@pytest.mark.parametrize("filename", ["../outside.webp", "nested/image.webp", "bad\\name.webp"])
def test_local_storage_rejects_paths_outside_media_directory(storage_settings, filename):
    with pytest.raises(local_media_service.LocalMediaError):
        local_media_service.save_variants({filename: b"data"})


def test_cloud_failure_saves_image_and_queues_one_email(storage_settings, fake_storage):
    from pathlib import Path

    fake_storage.fail = True
    product_service.create_product(
        {"id": "storage-product", "name_en": "Storage", "price_cents": 1000, "stock": 1}
    )
    image = product_image_service.add_image("storage-product", _photo())
    assert image["_storage_warning"]["notification_status"] == "queued"
    for column in ("image_url", "thumbnail_url", "zoom_url"):
        assert image[column].startswith("/static/products/")
        Image.open(
            Path(storage_settings.static_file_path) / image[column].removeprefix("/static/")
        ).verify()
    with get_db() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM media_storage_alerts").fetchone()["n"] == 1
    sender = FakeEmail()
    assert alerts.drain_media_storage_alerts(provider=sender) == 1
    assert sender.messages[0]["to"] == "admin@example.com"
    assert "saved locally" in sender.messages[0]["body"]
    assert _alert()["status"] == "sent"


def test_alert_sql_failure_does_not_roll_back_saved_image(
    storage_settings, fake_storage, monkeypatch
):
    fake_storage.fail = True
    product_service.create_product(
        {"id": "storage-product", "name_en": "Storage", "price_cents": 1000, "stock": 1}
    )
    execute = psycopg.Connection.execute

    def fail_alert_insert(conn, query, *args, **kwargs):
        if isinstance(query, str) and "INSERT INTO media_storage_alerts" in query:
            return execute(conn, "SELECT 1 / 0")
        return execute(conn, query, *args, **kwargs)

    monkeypatch.setattr(psycopg.Connection, "execute", fail_alert_insert)
    image = product_image_service.add_image("storage-product", _photo())
    assert image["_storage_warning"]["notification_status"] == "unavailable"
    assert product_image_service.list_images("storage-product")[0]["id"] == image["id"]


def test_one_alert_per_operation_and_no_resend_after_success(storage_settings):
    first = _queue()
    assert _queue() == first
    sender = FakeEmail()
    assert alerts.drain_media_storage_alerts(provider=sender) == 1
    assert alerts.drain_media_storage_alerts(provider=sender) == 0
    assert len(sender.messages) == 1


def test_transient_email_failure_retries_without_losing_media_alert(storage_settings):
    _queue()
    sender = FakeEmail()
    sender.error = TransientEmailError("temporary mail outage")
    assert alerts.drain_media_storage_alerts(provider=sender) == 1
    assert _alert()["status"] == "retry"
    assert _alert()["attempts"] == 1
    assert alerts.drain_media_storage_alerts(provider=sender) == 0
    with get_db() as conn:
        conn.execute(
            "UPDATE media_storage_alerts SET next_attempt_at = "
            "CURRENT_TIMESTAMP - INTERVAL '1 second'"
        )
    sender.error = None
    assert alerts.drain_media_storage_alerts(provider=sender) == 1
    assert _alert()["status"] == "sent"
    assert _alert()["attempts"] == 2


@pytest.mark.parametrize("permanent", [True, False])
def test_email_failures_stop_at_permanent_error_or_attempt_limit(storage_settings, permanent):
    _queue()
    sender = FakeEmail()
    sender.error = (
        PermanentEmailError("bad provider config") if permanent else TransientEmailError("outage")
    )
    if not permanent:
        with get_db() as conn:
            conn.execute("UPDATE media_storage_alerts SET attempts = 4")
    assert alerts.drain_media_storage_alerts(provider=sender) == 1
    assert _alert()["status"] == "failed_permanent"
    assert alerts.drain_media_storage_alerts(provider=sender) == 0


def test_unconfigured_email_is_truthful_and_can_send_after_configuration(
    storage_settings, monkeypatch
):
    monkeypatch.setattr(storage_settings, "admin_notification_email", "")
    assert _queue()["notification_status"] == "unconfigured"
    sender = FakeEmail()
    assert alerts.drain_media_storage_alerts(provider=sender) == 0
    monkeypatch.setattr(storage_settings, "admin_notification_email", "admin@example.com")
    assert alerts.drain_media_storage_alerts(provider=sender) == 1
    assert sender.messages[0]["to"] == "admin@example.com"


def test_expired_worker_cannot_complete_a_new_email_claim(storage_settings):
    _queue()
    first = alerts._claim_one()
    with get_db() as conn:
        conn.execute(
            "UPDATE media_storage_alerts SET lease_expires_at = "
            "CURRENT_TIMESTAMP - INTERVAL '1 second'"
        )
    second = alerts._claim_one()
    assert first["claim_token"] != second["claim_token"]
    alerts._finish(first, "sent")
    assert _alert()["status"] == "sending"
    assert _alert()["claim_token"] == second["claim_token"]
    alerts._finish(second, "sent")
    assert _alert()["status"] == "sent"


def test_staging_cleanup_failure_does_not_turn_a_complete_save_into_failure(
    storage_settings, monkeypatch
):
    unlink = Path.unlink

    def fail_temporary_cleanup(path, *args, **kwargs):
        if path.name.startswith(".media-"):
            raise OSError("temporary cleanup failed")
        return unlink(path, *args, **kwargs)

    monkeypatch.setattr(Path, "unlink", fail_temporary_cleanup)
    urls = local_media_service.save_variants({"saved.webp": b"complete"})
    assert local_media_service.existing_url("saved.webp") == urls["saved.webp"]


def test_media_alert_respects_existing_email_suppression(storage_settings):
    _queue()
    with get_db() as conn:
        conn.execute(
            "INSERT INTO suppressed_emails (email, reason) VALUES (%s, 'hard_bounce')",
            ("admin@example.com",),
        )
    sender = FakeEmail()
    assert alerts.drain_media_storage_alerts(provider=sender) == 1
    assert sender.messages == []
    assert _alert()["last_error"] == "recipient_suppressed"
