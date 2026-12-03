"""Admin order filtering must happen before count and pagination."""

import json

import pytest

from conftest import FAKE_SESSION_ID


def seed_order(
    db,
    order_id,
    *,
    name="Buyer",
    email=None,
    details=None,
    status="pending",
    created_at="2026-12-03T10:00:00Z",
):
    db.execute(
        """INSERT INTO orders (id, session_id, status, total_cents, customer_email,
               customer_name, payment_method, payment_status, delivery_details,
               created_at, updated_at)
           VALUES (%s, %s, %s, 2500, %s, %s, 'cod', 'cod_pending', %s, %s, %s)""",
        (
            order_id,
            FAKE_SESSION_ID,
            status,
            email or f"{order_id}@example.com",
            name,
            json.dumps(details, ensure_ascii=False) if details is not None else None,
            created_at,
            created_at,
        ),
    )
    db.commit()


@pytest.mark.asyncio
async def test_admin_search_reaches_beyond_first_hundred(admin_client, db):
    for index in range(105):
        seed_order(db, f"order-{index:03}")
    first = (await admin_client.get("/v1/admin/orders", params={"limit": 100})).json()
    assert first["total"] == 105
    assert len(first["items"]) == 100
    assert first["items"][0]["id"] == "order-104"
    last = (await admin_client.get("/v1/admin/orders", params={"limit": 100, "page": 2})).json()
    assert len(last["items"]) == 5
    assert last["items"][-1]["id"] == "order-000"
    match = (
        await admin_client.get("/v1/admin/orders", params={"search": "ORDER-000@EXAMPLE.COM"})
    ).json()
    assert match["total"] == 1
    assert [item["id"] for item in match["items"]] == ["order-000"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "query",
    [
        "купувач",
        "СОФИЯ",
        "100%_wax",
        "12345",
        "cod_pending",
        "  buyer@example.com  ",
        "София 100%_wax 12345",
    ],
)
async def test_admin_search_preserves_fields_unicode_and_literals(admin_client, db, query):
    seed_order(
        db,
        "match",
        name="Купувач",
        email="buyer@example.com",
        details={"city": "София", "street": "100%_wax", "phone": 12345},
    )
    seed_order(db, "other", name="Unrelated", details={"street": "100zzwax"}, status="confirmed")
    response = await admin_client.get(
        "/v1/admin/orders", params={"search": query, "status": "pending"}
    )
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert [item["id"] for item in response.json()["items"]] == ["match"]


@pytest.mark.asyncio
async def test_admin_search_treats_percent_and_underscore_literally(admin_client, db):
    seed_order(db, "literal", name="100%_wax")
    seed_order(db, "wildcard", name="100zzwax")
    response = await admin_client.get("/v1/admin/orders", params={"search": "%_"})
    assert response.status_code == 200
    assert [item["id"] for item in response.json()["items"]] == ["literal"]


@pytest.mark.asyncio
async def test_admin_search_does_not_include_json_keys_or_nested_values(admin_client, db):
    seed_order(
        db, "json-shape", details={"private_marker": "normal", "nested": {"value": "secret_marker"}}
    )
    for query in ("private_marker", "secret_marker"):
        response = await admin_client.get("/v1/admin/orders", params={"search": query})
        assert response.status_code == 200
        assert response.json()["total"] == 0


@pytest.mark.asyncio
async def test_admin_dates_are_inclusive_from_exclusive_before_and_filter_before_count(
    admin_client, db
):
    seed_order(db, "before", created_at="2026-12-02T21:59:59Z")
    seed_order(db, "start", created_at="2026-12-02T22:00:00Z")
    seed_order(db, "inside", created_at="2026-12-03T10:00:00Z")
    seed_order(db, "end", created_at="2026-12-03T22:00:00Z")
    params = {
        "created_from": "2026-12-03T00:00:00+02:00",
        "created_before": "2026-12-04T00:00:00+02:00",
        "search": "example.com",
        "payment_method": "cod",
        "limit": 1,
    }
    first = await admin_client.get("/v1/admin/orders", params=params)
    assert first.status_code == 200
    assert first.json()["total"] == 2
    assert first.json()["items"][0]["id"] == "inside"
    second = await admin_client.get("/v1/admin/orders", params={**params, "page": 2})
    assert second.json()["total"] == 2
    assert second.json()["items"][0]["id"] == "start"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "params",
    [
        {"created_from": "not-a-date"},
        {"created_from": "2026-12-03T00:00:00"},
        {"created_from": "2026-12-04T00:00:00Z", "created_before": "2026-12-03T00:00:00Z"},
        {"created_from": "2026-12-03T00:00:00Z", "created_before": "2026-12-03T00:00:00Z"},
    ],
)
async def test_admin_rejects_invalid_date_bounds(admin_client, params):
    assert (await admin_client.get("/v1/admin/orders", params=params)).status_code == 422


@pytest.mark.asyncio
async def test_admin_page_after_one_thousand_is_not_clamped(admin_client, db):
    db.execute(
        """INSERT INTO orders (id, session_id, total_cents, customer_email, payment_method,
              payment_status, created_at, updated_at)
           SELECT 'order-' || lpad(n::text, 4, '0'), %s, 2500, 'buyer@example.com', 'cod',
              'cod_pending', '2026-12-03T10:00:00Z', '2026-12-03T10:00:00Z'
           FROM generate_series(1, 1001) n""",
        (FAKE_SESSION_ID,),
    )
    db.commit()
    response = await admin_client.get(
        "/v1/admin/orders", params={"limit": 1, "page": 1001, "search": "   "}
    )
    assert response.status_code == 200
    assert response.json()["page"] == 1001
    assert response.json()["total"] == 1001
    assert response.json()["items"][0]["id"] == "order-0001"


@pytest.mark.asyncio
@pytest.mark.parametrize("details", ["", "invalid legacy json", "[]", "null"])
async def test_admin_search_tolerates_legacy_delivery_details(admin_client, db, details):
    seed_order(db, "legacy", email="legacy@example.com")
    db.execute("UPDATE orders SET delivery_details = %s WHERE id = 'legacy'", (details,))
    db.commit()
    response = await admin_client.get("/v1/admin/orders", params={"search": "legacy@example.com"})
    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["items"][0]["id"] == "legacy"
