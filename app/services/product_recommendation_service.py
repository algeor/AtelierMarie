"""Public product-to-product ranking, independent of customer activity."""

from app.config import get_settings
from app.database import DbConnection, get_db
from app.services import (
    pricing,
    product_embedding_service,
    product_image_service,
    product_video_service,
    taxonomy_service,
)
from app.services.product_service import (
    Locale,
    NotFoundError,
    _apply_orderability_fields,
    _resolve_locale_fields,
    _row_to_dict,
)

DEFAULT_LIMIT = 4
MAX_LIMIT = 12
TYPE_WEIGHT = 50
CATEGORY_WEIGHT = 20
LABEL_WEIGHT = 6
MAX_SHARED_LABELS = 3
ORDERABLE_WEIGHT = 4
AVAILABLE_NOW_WEIGHT = 2
FEATURED_WEIGHT = 1
SEMANTIC_WEIGHT = 5


def normalize_limit(limit: int) -> int:
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 1:
        raise ValueError("Recommendation limit must be a positive integer")
    return min(limit, MAX_LIMIT)


def _load_candidates(conn: DbConnection, source: dict, limit: int | None) -> tuple[list[dict], int]:
    """Rank the full public catalog before bounding product hydration."""
    params = {
        "product_id": source["id"],
        "product_type": source["product_type_slug"],
        "category": source["category_slug"] or None,
        "type_weight": TYPE_WEIGHT,
        "category_weight": CATEGORY_WEIGHT,
        "label_weight": LABEL_WEIGHT,
        "max_labels": MAX_SHARED_LABELS,
        "orderable_weight": ORDERABLE_WEIGHT,
        "available_weight": AVAILABLE_NOW_WEIGHT,
        "featured_weight": FEATURED_WEIGHT,
        "limit": limit,
    }
    rows = conn.execute(
        """
        WITH shared_labels AS (
            SELECT candidate.product_id, COUNT(DISTINCT candidate.label_slug) AS shared_count
            FROM product_label_assignments candidate
            JOIN product_label_assignments selected
              ON selected.label_slug = candidate.label_slug
             AND selected.product_id = %(product_id)s
            GROUP BY candidate.product_id
        ), signals AS (
            SELECT p.*,
                COALESCE(p.product_type_slug = %(product_type)s
                    AND p.product_type_slug <> '', FALSE) AS same_type,
                COALESCE(p.category_slug = %(category)s
                    AND p.category_slug <> '', FALSE) AS same_category,
                COALESCE(sl.shared_count, 0) AS shared_count
            FROM products p
            LEFT JOIN shared_labels sl ON sl.product_id = p.id
            WHERE p.is_active = 1 AND p.id <> %(product_id)s
        ), ranked AS (
            SELECT signals.*,
                (same_type OR same_category OR shared_count > 0) AS related,
                (CASE WHEN same_type THEN %(type_weight)s ELSE 0 END
                 + CASE WHEN same_category THEN %(category_weight)s ELSE 0 END
                 + LEAST(shared_count, %(max_labels)s) * %(label_weight)s
                 + %(orderable_weight)s
                 + CASE WHEN stock > 0 THEN %(available_weight)s ELSE 0 END
                 + CASE WHEN is_featured = 1 THEN %(featured_weight)s ELSE 0 END
                ) AS rule_score
            FROM signals
        )
        SELECT ranked.*, COUNT(*) OVER () AS candidate_total
        FROM ranked
        ORDER BY related DESC, rule_score DESC, created_at DESC, id COLLATE "C" ASC
        LIMIT %(limit)s
        """,
        params,
    ).fetchall()
    # Every active product is currently orderable, even with stock zero. The
    # SQL's constant boost agrees with product_service._apply_orderability_fields.
    return rows, int(rows[0]["candidate_total"]) if rows else 0


def recommend_products(product_id: str, locale: Locale = "en", limit: int = DEFAULT_LIMIT) -> dict:
    """Return existing public product models and list metadata."""
    limit = normalize_limit(limit)
    with get_db() as conn:
        source = conn.execute(
            "SELECT * FROM products WHERE id = %s AND is_active = 1", (product_id,)
        ).fetchone()
        if source is None:
            raise NotFoundError(f"Product not found: {product_id}")
        settings = get_settings()
        rows, total = _load_candidates(
            conn, source, None if settings.product_semantic_enabled else limit
        )
        if settings.product_semantic_enabled:
            scores = product_embedding_service.semantic_scores(
                conn,
                source,
                rows,
                model=settings.product_embedding_model,
                revision=settings.product_embedding_revision,
                backend=settings.product_similarity_backend,
            )
            if scores:
                rows.sort(key=lambda row: row["id"])
                rows.sort(key=lambda row: row["created_at"], reverse=True)
                rows.sort(
                    key=lambda row: (
                        row["related"],
                        row["rule_score"] + SEMANTIC_WEIGHT * scores.get(row["id"], 0),
                    ),
                    reverse=True,
                )
            rows = rows[:limit]
        products = [_resolve_locale_fields(_row_to_dict(row), locale) for row in rows]
        taxonomy_service.resolve_products_taxonomy(conn, products, locale)

    now = pricing.now_utc()
    products = [
        _apply_orderability_fields(pricing.annotate_product_pricing(p, now, public=True))
        for p in products
    ]
    for product in products:
        for field in (
            "same_type",
            "same_category",
            "shared_count",
            "related",
            "rule_score",
            "candidate_total",
        ):
            product.pop(field, None)
    products = product_image_service.attach_image_fields(products)
    products = product_video_service.attach_video_fields(products, public_only=True)
    return {"products": products, "total": total, "page": 1, "limit": limit}
