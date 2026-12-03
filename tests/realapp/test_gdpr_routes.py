"""GDPR authorization and session revocation through real middleware."""

import uuid

from httpx import ASGITransport, AsyncClient

from app.config import get_settings
from app.models.users import UserResponse
from app.services.auth_service import create_jwt
from conftest import ADMIN_API_KEY


async def test_admin_jwt_db_role_and_target_session_revocation(client, app, db):
    settings = get_settings()
    response = await client.post("/v1/admin/gdpr/erasure", json={"email": "target@example.com"})
    assert response.status_code == 401
    admin_sid = client.cookies.get(settings.session_cookie_name)
    target_sid = str(uuid.uuid4())
    db.execute(
        "INSERT INTO users(id,google_id,email,is_admin) VALUES "
        "('operator','google-operator','operator@example.com',1),"
        "('customer','google-customer','target@example.com',0)"
    )
    db.execute("UPDATE sessions SET user_id='operator' WHERE id=%s", (admin_sid,))
    db.execute(
        "INSERT INTO sessions(id,user_id,expires_at) VALUES "
        "(%s,'customer',CURRENT_TIMESTAMP+INTERVAL '1 day')",
        (target_sid,),
    )
    db.commit()
    admin_token = create_jwt(
        UserResponse(id="operator", email="operator@example.com", is_admin=True), admin_sid
    )
    target_token = create_jwt(
        UserResponse(id="customer", email="target@example.com", is_admin=True), target_sid
    )
    client.cookies.set(settings.jwt_cookie_name, admin_token)
    async with AsyncClient(transport=ASGITransport(app=app), base_url="https://test") as customer:
        customer.cookies.set(settings.session_cookie_name, target_sid)
        customer.cookies.set(settings.jwt_cookie_name, target_token)
        forbidden = await customer.post(
            "/v1/admin/gdpr/erasure",
            headers={"Authorization": "Bearer " + ADMIN_API_KEY},
            json={"email": "target@example.com"},
        )
        assert forbidden.status_code == 403  # DB role wins over token claim and valid API key.
        result = await client.post(
            "/v1/admin/gdpr/erasure",
            json={
                "mode": "execute",
                "operation_id": str(uuid.uuid4()),
                "email": "target@example.com",
            },
        )
        assert result.status_code == 200 and result.json()["analytics_complete"]
        assert result.json()["counts"]["sessions"]["deleted"] == 1
        old_token = await customer.get("/v1/auth/me")
        assert old_token.status_code == 401
    db.execute("UPDATE users SET is_admin=0 WHERE id='operator'")
    db.commit()
    demoted = await client.post("/v1/admin/gdpr/erasure", json={"email": "missing@example.com"})
    assert demoted.status_code == 403
    assert db.execute("SELECT COUNT(*) AS n FROM gdpr_erasure_operations").fetchone()["n"] == 1
