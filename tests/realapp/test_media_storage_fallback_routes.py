"""Fallback uploads stay successful and expose warnings only to admin clients."""

import io
import json

import pytest
from PIL import Image

from app.config import get_settings
from app.database import get_db
from app.services import local_media_service, product_service
from app.services.media_storage_alert_service import WARNING_HEADER, queue_fallback_alert


@pytest.fixture()
def media(app, db, fake_storage, monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "static_file_path", str(tmp_path))
    for route in app.routes:
        if getattr(route, "path", None) == "/static":
            monkeypatch.setattr(route.app, "directory", str(tmp_path))
            monkeypatch.setattr(route.app, "all_directories", [str(tmp_path)])
    monkeypatch.setattr(get_settings(), "admin_notification_email", "admin@example.com")
    fake_storage.fail = True
    product_service.create_product(
        {"id": "storage-product", "name_en": "Storage", "price_cents": 1000, "stock": 1}
    )
    data = io.BytesIO()
    Image.new("RGB", (30, 30), color="white").save(data, format="JPEG")
    return data.getvalue()


@pytest.mark.parametrize(
    "path",
    [
        "/v1/admin/products/storage-product/images",
        "/v1/admin/about/sections/hero/image",
        "/v1/admin/home/sections/hero/image",
        "/v1/admin/site-media/assets/home_hero/image",
    ],
)
async def test_cloud_failure_returns_success_and_dismissible_warning(media, admin_client, path):
    response = await admin_client.post(
        path,
        files={"file": ("image.jpg", media, "image/jpeg")},
        headers={"Origin": "http://localhost:3000"},
    )
    assert response.status_code in (200, 201)
    warning = json.loads(response.headers[WARNING_HEADER])
    assert WARNING_HEADER in response.headers["access-control-expose-headers"]
    assert warning["code"] == "r2_upload_failed"
    assert warning["notification_status"] == "queued"
    assert "_storage_warning" not in response.json()
    image_url = response.json().get("image_url") or response.json().get("image")
    assert image_url.startswith("/static/products/")
    with get_db() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM media_storage_alerts").fetchone()["n"] == 1


async def test_public_about_uses_local_fallback_without_exposing_admin_warning(
    media, admin_client, client
):
    saved = await admin_client.post(
        "/v1/admin/about/sections/hero/image", files={"file": ("image.jpg", media, "image/jpeg")}
    )
    public = await client.get("/v1/about")
    assert WARNING_HEADER not in public.headers
    hero = public.json()["sections"][0]
    assert hero["image"] == saved.json()["image"]
    assert "storage_warning" not in hero
    served = await client.get(hero["image"])
    assert served.status_code == 200
    assert served.headers["content-type"] == "image/webp"


async def test_local_failure_is_not_reported_as_success(media, admin_client, monkeypatch):
    def fail_local(*args):
        raise local_media_service.LocalMediaError("disk unavailable")

    monkeypatch.setattr(local_media_service, "save_variants", fail_local)
    response = await admin_client.post(
        "/v1/admin/products/storage-product/images",
        files={"file": ("image.jpg", media, "image/jpeg")},
    )
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "media_storage_failed"
    with get_db() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM product_images").fetchone()["n"] == 0
        assert (
            conn.execute("SELECT failure_code FROM media_storage_alerts").fetchone()["failure_code"]
            == "r2_and_local_save_failed"
        )


async def test_ready_video_poll_exposes_storage_notice_without_changing_public_data(
    media, admin_client, client
):
    media_id = "e" * 32
    with get_db() as conn:
        conn.execute(
            "INSERT INTO product_videos (id, product_id, status, video_url) "
            "VALUES (%s, 'storage-product', 'ready', '/static/products/local_video.mp4')",
            (media_id,),
        )
        queue_fallback_alert(
            conn,
            media_kind="video",
            owner_slug="storage-product",
            media_id=media_id,
            failure_code="r2_upload_failed",
        )
    response = await admin_client.get("/v1/admin/products/storage-product/video")
    assert response.status_code == 200
    assert json.loads(response.headers[WARNING_HEADER])["operation_id"] == (
        f"video:storage-product:{media_id}"
    )
    assert "storage_warning" not in response.json()
    editor = await admin_client.get("/v1/admin/products/storage-product")
    assert editor.status_code == 200
    assert json.loads(editor.headers[WARNING_HEADER])["operation_id"] == (
        f"video:storage-product:{media_id}"
    )
    public = await client.get("/v1/products/storage-product")
    assert public.status_code == 200
    assert WARNING_HEADER not in public.headers
