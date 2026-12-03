"""Recommendation outcomes against a disposable Postgres catalog."""

import pytest

from app.services import product_recommendation_service as recommendations
from app.services import product_service
from app.services.product_service import NotFoundError


@pytest.fixture
def catalog(db):
    ids = []
    labels = [f"recommendation-label-{i}" for i in range(4)]
    for label in labels:
        db.execute("INSERT INTO product_labels (slug, name_en) VALUES (%s, %s)", (label, label))
    db.commit()

    def add(
        product_id,
        *,
        product_type="recommendation-candle",
        category="recommendation-medium",
        label_count=0,
        stock=5,
        featured=False,
        active=True,
        created="2026-01-01T00:00:00Z",
    ):
        db.execute(
            """INSERT INTO products
            (id, name_en, name_bg, description_en, price_cents, product_type_slug,
             category_slug, stock, is_featured, is_active, created_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (
                product_id,
                f"EN {product_id}",
                f"BG {product_id}",
                "English description",
                2500,
                product_type,
                category,
                stock,
                int(featured),
                int(active),
                created,
            ),
        )
        for label in labels[:label_count]:
            db.execute("INSERT INTO product_label_assignments VALUES (%s, %s)", (product_id, label))
        ids.append(product_id)
        db.commit()

    yield add
    for product_id in ids:
        db.execute("DELETE FROM products WHERE id = %s", (product_id,))
    for label in labels:
        db.execute("DELETE FROM product_labels WHERE slug = %s", (label,))
    db.commit()


def ids(result):
    return [p["id"] for p in result["products"]]


def test_taxonomy_outweighs_stock_and_featured_with_public_orderability(catalog):
    catalog("source", label_count=4)
    catalog("crafted", label_count=2, stock=0)
    catalog("ready-featured", label_count=1, featured=True)
    catalog("other-type", product_type="recommendation-soap", label_count=3, featured=True)
    catalog("inactive", active=False, label_count=4)
    result = recommendations.recommend_products("source")
    assert ids(result) == ["crafted", "ready-featured", "other-type"]
    crafted = result["products"][0]
    assert crafted["can_order"] is True
    assert crafted["available_now"] is False
    assert crafted["availability_status"] == "crafted_later"
    detail = product_service.get_product("crafted")
    for field in (
        "stock",
        "can_order",
        "available_now",
        "availability_status",
        "effective_price_cents",
        "images",
        "video",
    ):
        assert crafted[field] == detail[field]
    assert result["total"] == 3


def test_matching_candidates_precede_commercial_fallback(catalog):
    catalog("source", label_count=1)
    catalog("match", product_type="other", category=None, label_count=1, stock=0)
    catalog("fallback-featured", product_type="other", category=None, featured=True)
    catalog("fallback-ready", product_type="other", category=None)
    catalog("fallback-crafted", product_type="other", category=None, stock=0)
    assert ids(recommendations.recommend_products("source")) == [
        "match",
        "fallback-featured",
        "fallback-ready",
        "fallback-crafted",
    ]


def test_label_boost_is_capped_and_id_breaks_complete_ties(catalog):
    catalog("source", label_count=4)
    catalog("z-four-labels", label_count=4)
    catalog("a-three-labels", label_count=3)
    catalog("b-two-labels", label_count=2)
    assert ids(recommendations.recommend_products("source")) == [
        "a-three-labels",
        "z-four-labels",
        "b-two-labels",
    ]


def test_null_categories_are_not_matches_and_fallback_is_deterministic(catalog):
    catalog("source", category=None)
    catalog("z-null-category", product_type="other", category=None)
    catalog("a-real-category", product_type="other")
    assert ids(recommendations.recommend_products("source")) == [
        "a-real-category",
        "z-null-category",
    ]


def test_freshness_then_id_is_stable_across_calls_and_locales(catalog):
    catalog("source")
    catalog("old", created="2025-01-01T00:00:00Z")
    catalog("z-new")
    catalog("a-new")
    for locale in ("en", "bg", "en"):
        result = recommendations.recommend_products("source", locale)
        assert ids(result) == ["a-new", "z-new", "old"]
        assert result["products"][0]["name"] == f"{locale.upper()} a-new"


def test_rank_whole_catalog_before_limit_and_count_all_candidates(catalog):
    catalog("source", label_count=3)
    for i in range(25):
        catalog(f"ordinary-{i:02}", created="2026-02-01T00:00:00Z")
    catalog("old-best", label_count=3, created="2025-01-01T00:00:00Z")
    result = recommendations.recommend_products("source", limit=1)
    assert ids(result) == ["old-best"]
    assert result["total"] == 26
    assert len(recommendations.recommend_products("source", limit=100)["products"]) == 12
    assert recommendations.recommend_products("source", limit=100)["limit"] == 12


def test_empty_and_missing_or_inactive_sources(catalog):
    catalog("source")
    assert recommendations.recommend_products("source") == {
        "products": [],
        "total": 0,
        "page": 1,
        "limit": 4,
    }
    catalog("inactive", active=False)
    for product_id in ("missing", "inactive"):
        with pytest.raises(NotFoundError):
            recommendations.recommend_products(product_id)


@pytest.mark.parametrize("limit", [0, -1, 1.5, True])
def test_service_rejects_invalid_limits(limit):
    with pytest.raises(ValueError):
        recommendations.normalize_limit(limit)
