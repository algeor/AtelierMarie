"""Catalogue ordering is global, deterministic and controlled by admin type priorities."""

import importlib.util
from pathlib import Path
from unittest.mock import patch

import pytest

from app.database import get_db
from app.services import product_service, taxonomy_service


@pytest.fixture()
def catalogue(app):
    rows = [
        ("c-b", "candles", "Beta", 3000, "2026-01-02"),
        ("c-a", "candles", "Zulu", 3000, "2026-01-02"),
        ("c-old", "candles", "Omega", 4000, "2026-01-01"),
        ("box", "boxes", "Delta", 5000, "2026-01-04"),
        ("souvenir", "souvenirs", "Alpha", 1000, "2026-01-05"),
    ]
    for product_id, kind, name, price, created in rows:
        product_service.create_product(
            {
                "id": product_id,
                "name_en": name,
                "description_en": "catalogue gift",
                "description_bg": "catalogue gift",
                "product_type": kind,
                "price_cents": price,
                "stock": 5,
            }
        )
        with get_db() as conn:
            conn.execute("UPDATE products SET created_at = %s WHERE id = %s", (created, product_id))
    return rows


def ids(products):
    return [product["id"] for product in products]


def test_shop_order_across_pages(catalogue):
    pages = [product_service.list_products(page=page, limit=2) for page in range(1, 4)]
    assert all(total == 5 for _, total in pages)
    assert ids([p for products, _ in pages for p in products]) == [
        "c-a",
        "c-b",
        "c-old",
        "box",
        "souvenir",
    ]


def test_admin_can_move_souvenirs_before_candles(catalogue):
    taxonomy_service.update_term("product-types", "souvenirs", {"sort_order": 0})
    taxonomy_service.update_term("product-types", "candles", {"sort_order": 1})
    taxonomy_service.update_term("product-types", "boxes", {"sort_order": 2})
    products, total = product_service.list_products(limit=2)
    assert total == 5
    assert ids(products) == ["souvenir", "c-a"]


def test_equal_priorities_and_inactive_types(catalogue):
    taxonomy_service.update_term("product-types", "boxes", {"sort_order": 0})
    assert ids(product_service.list_products(limit=2)[0]) == ["box", "c-a"]
    taxonomy_service.update_term("product-types", "candles", {"is_active": False})
    products, total = product_service.list_products()
    assert total == 5
    assert ids(products) == ["box", "souvenir", "c-a", "c-b", "c-old"]
    filtered, total = product_service.list_products(product_type="candles", in_stock=True)
    assert total == 3
    assert ids(filtered) == ["c-a", "c-b", "c-old"]


@pytest.mark.parametrize(
    "sort,expected",
    [
        ("name", ["souvenir", "c-b", "box", "c-old", "c-a"]),
        ("newest", ["souvenir", "box", "c-a", "c-b", "c-old"]),
        ("price_asc", ["souvenir", "c-a", "c-b", "c-old", "box"]),
        ("price_desc", ["box", "c-old", "c-a", "c-b", "souvenir"]),
    ],
)
async def test_explicit_sort_before_browse_and_search_pagination(client, catalogue, sort, expected):
    for query in ["", "&q=gift"]:
        collected = []
        for page in range(1, 4):
            response = await client.get(f"/v1/products?limit=2&page={page}&sort={sort}{query}")
            assert response.status_code == 200
            assert response.json()["total"] == 5
            collected.extend(ids(response.json()["products"]))
        assert collected == expected


def test_price_sort_uses_discount_before_type_priority(catalogue):
    product_service.update_product("box", {"discount_percent": 90})
    assert ids(product_service.list_products(sort="price_asc", limit=2)[0]) == ["box", "souvenir"]
    assert ids(product_service.search_products("gift", sort="price_asc", limit=2)) == [
        "box",
        "souvenir",
    ]


def test_name_sort_uses_displayed_bulgarian_fallback(catalogue):
    product_service.update_product("c-a", {"name_bg": "Aardvark"})
    products, _ = product_service.list_products(locale="bg", sort="name", limit=2)
    assert ids(products) == ["c-a", "souvenir"]
    assert products[1]["name"] == "Alpha"
    assert ids(product_service.search_products("gift", locale="bg", sort="name", limit=2)) == [
        "c-a",
        "souvenir",
    ]


def test_search_relevance_overrides_type_priority(catalogue):
    product_service.update_product("souvenir", {"description_en": "gift gift gift gift gift"})
    assert product_service.search_products("gift", limit=1)[0]["id"] == "souvenir"


def migration_module():
    path = Path(__file__).parents[1] / "alembic/versions/20261203_0011_souvenirs_product_type.py"
    spec = importlib.util.spec_from_file_location("souvenirs_migration", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_souvenirs_migration_preserves_customized_term_and_assignments(db, catalogue):
    db.execute(
        "UPDATE product_types SET name_en = 'Keepsakes', sort_order = -4, is_active = 0 "
        "WHERE slug = 'souvenirs'"
    )
    before = db.execute("SELECT * FROM product_types ORDER BY slug").fetchall()
    module = migration_module()
    with patch.object(module.op, "execute", db.execute):
        module.upgrade()
        module.downgrade()
    assert db.execute("SELECT * FROM product_types ORDER BY slug").fetchall() == before
    assert (
        db.execute("SELECT product_type_slug FROM products WHERE id = 'souvenir'").fetchone()[
            "product_type_slug"
        ]
        == "souvenirs"
    )


def test_souvenirs_migration_appends_without_resetting_order(db):
    db.execute("DELETE FROM product_types WHERE slug = 'souvenirs'")
    db.execute("UPDATE product_types SET sort_order = 10 WHERE slug = 'boxes'")
    before = db.execute("SELECT * FROM product_types ORDER BY slug").fetchall()
    module = migration_module()
    with patch.object(module.op, "execute", db.execute):
        module.upgrade()
        module.upgrade()
    assert (
        db.execute("SELECT * FROM product_types WHERE slug != 'souvenirs' ORDER BY slug").fetchall()
        == before
    )
    term = db.execute("SELECT * FROM product_types WHERE slug = 'souvenirs'").fetchone()
    assert (term["name_en"], term["name_bg"], term["sort_order"], term["is_active"]) == (
        "Souvenirs",
        "Сувенири",
        11,
        1,
    )
