"""Public recommendation HTTP contract and graceful availability errors."""

import pytest
from psycopg import OperationalError
from psycopg_pool import PoolTimeout

from app.services import product_recommendation_service, product_service


@pytest.fixture
def products(app):
    for product_id, stock in (("source", 5), ("crafted", 0), ("ready", 3)):
        product_service.create_product(
            {
                "id": product_id,
                "name_en": product_id,
                "name_bg": f"BG {product_id}",
                "price_cents": 2500,
                "stock": stock,
            }
        )


@pytest.mark.asyncio
async def test_public_list_shape_orderability_and_detail_unchanged(client, products):
    before = (await client.get("/v1/products/source")).json()
    response = await client.get("/v1/products/source/recommendations?locale=bg")
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {"products", "total", "page", "limit"}
    assert body["total"] == 2
    assert body["limit"] == 4
    assert body["page"] == 1
    assert {p["id"] for p in body["products"]} == {"ready", "crafted"}
    for product in body["products"]:
        assert set(product) == set(before)
        assert product["name"].startswith("BG")
        assert product == (await client.get(f"/v1/products/{product['id']}?locale=bg")).json()
    assert before == (await client.get("/v1/products/source")).json()


@pytest.mark.asyncio
@pytest.mark.parametrize("limit,expected", [(1, 1), (12, 12), (100, 12)])
async def test_limits_are_bounded(client, products, limit, expected):
    response = await client.get(f"/v1/products/source/recommendations?limit={limit}")
    assert response.status_code == 200
    assert response.json()["limit"] == expected
    assert len(response.json()["products"]) <= expected


@pytest.mark.asyncio
@pytest.mark.parametrize("query", ["limit=0", "limit=-1", "limit=1.5", "limit=bad", "locale=de"])
async def test_validation_envelope(client, query):
    response = await client.get(f"/v1/products/source/recommendations?{query}")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.asyncio
async def test_missing_inactive_and_empty_results(client, products):
    for product_id in ("ready", "crafted"):
        product_service.deactivate_product(product_id)
    empty = await client.get("/v1/products/source/recommendations")
    assert empty.json() == {"products": [], "total": 0, "page": 1, "limit": 4}
    for product_id in ("missing", "ready"):
        response = await client.get(f"/v1/products/{product_id}/recommendations")
        detail = await client.get(f"/v1/products/{product_id}")
        assert response.status_code == detail.status_code == 404
        assert response.json() == detail.json()


@pytest.mark.asyncio
@pytest.mark.parametrize("error", [OperationalError("unavailable"), PoolTimeout("timeout")])
async def test_database_failure_returns_unavailable_not_empty(client, monkeypatch, error):
    def fail(*args):
        raise error

    monkeypatch.setattr(product_recommendation_service, "recommend_products", fail)
    response = await client.get("/v1/products/source/recommendations")
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "SERVICE_UNAVAILABLE"
