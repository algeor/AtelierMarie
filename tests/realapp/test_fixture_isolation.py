"""Real-app fixture setup must preserve already-configured fake media storage."""

import io

from PIL import Image

from app.config import get_settings
from tests.conftest import R2_TEST_PUBLIC_BASE


async def test_admin_client_keeps_media_settings_installed_before_client_setup(
    fake_storage, admin_client
):
    # Parameter order deliberately configures fake storage before the client.
    # Clearing cached Settings in the client fixture used to lose the public base.
    photo = io.BytesIO()
    Image.new("RGB", (32, 32), color="white").save(photo, format="JPEG")
    response = await admin_client.post(
        "/v1/admin/about/sections/hero/image",
        files={"file": ("hero.jpg", photo.getvalue(), "image/jpeg")},
    )

    assert response.status_code == 200
    image_id = response.json()["image_id"]
    assert response.json()["image"] == (
        f"{R2_TEST_PUBLIC_BASE}/products/about-hero_{image_id}.webp"
    )
    assert f"products/about-hero_{image_id}.webp" in fake_storage.objects


async def test_real_client_retains_its_secure_session_across_requests(client):
    cookie_name = get_settings().session_cookie_name
    first = await client.get("/v1/cart")
    assert first.status_code == 200
    first_session = client.cookies.get(cookie_name)
    assert first_session
    assert any("secure" in value.lower() for value in first.headers.get_list("set-cookie"))

    second = await client.get("/v1/cart")
    assert second.status_code == 200
    assert client.cookies.get(cookie_name) == first_session
    # Middleware deliberately reissues the same cookie on every response.
    assert second.cookies.get(cookie_name) == first_session
