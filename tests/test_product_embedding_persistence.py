"""Fake-provider persistence, refresh, hybrid ranking and actual SQL fallback."""

import json
import os

import pytest
from psycopg.types.json import Jsonb

from app.config import get_settings
from app.database import get_db
from app.services import product_embedding_service as embeddings
from app.services import product_recommendation_service as recommendations
from app.services import product_service

MODEL, REVISION = "fake-multilingual-model", "revision-1"


class FakeProvider:
    def __init__(self):
        self.calls = 0

    def embed(self, texts):
        self.calls += 1
        return [
            [0, 1] if json.loads(text)["name_en"] == "candidate-a" else [1, 0] for text in texts
        ]


@pytest.fixture
def catalog(app, db, monkeypatch):
    for pid in ("embed-source", "candidate-a", "candidate-z"):
        product_service.create_product(
            {
                "id": pid,
                "name_en": pid,
                "name_bg": "Свещ",
                "description_en": "Scented candle",
                "price_cents": 2500,
                "stock": 0,
            }
        )
    db.execute("UPDATE products SET created_at = '2026-01-01T00:00:00Z'")
    db.commit()
    monkeypatch.setenv("PRODUCT_SEMANTIC_ENABLED", "true")
    monkeypatch.setenv("PRODUCT_EMBEDDING_MODEL", MODEL)
    monkeypatch.setenv("PRODUCT_EMBEDDING_REVISION", REVISION)
    monkeypatch.setenv("PRODUCT_SIMILARITY_BACKEND", "python")
    get_settings.cache_clear()
    yield FakeProvider()
    get_settings.cache_clear()


def refresh(provider, **kwargs):
    return embeddings.refresh_embeddings(provider, model=MODEL, revision=REVISION, **kwargs)


def recommended_ids():
    return [p["id"] for p in recommendations.recommend_products("embed-source")["products"]]


def test_refresh_is_repeatable_and_hybrid_changes_close_ranks(catalog):
    assert recommended_ids() == ["candidate-a", "candidate-z"]
    assert refresh(catalog)["refreshed"] == 3
    assert recommended_ids() == ["candidate-z", "candidate-a"]
    result = refresh(catalog)
    assert result["unchanged"] == 3 and result["refreshed"] == 0
    assert catalog.calls == 1
    with get_db() as conn:
        assert conn.execute("SELECT COUNT(*) AS n FROM product_embeddings").fetchone()["n"] == 3
    assert refresh(catalog, force=True)["refreshed"] == 3


def test_dry_run_and_missing_provider_are_safe(catalog):
    assert refresh(None, dry_run=True)["pending"] == 3
    assert refresh(None)["failed"] == 3
    assert recommended_ids() == ["candidate-a", "candidate-z"]
    assert catalog.calls == 0


def test_content_and_label_edits_refresh_but_stock_price_do_not(catalog):
    refresh(catalog)
    product_service.update_product("candidate-z", {"stock": 1, "price_cents": 2600})
    assert refresh(catalog)["unchanged"] == 3
    product_service.update_product("candidate-z", {"description_bg": "Нов аромат"})
    assert refresh(catalog)["refreshed"] == 1
    product_service.update_product("candidate-z", {"labels": ["gift"]})
    assert refresh(catalog)["refreshed"] == 1


def test_failed_refresh_preserves_existing_vectors(catalog):
    refresh(catalog)
    with get_db() as conn:
        before = conn.execute("SELECT * FROM product_embeddings ORDER BY product_id").fetchall()

    class FailingProvider:
        def embed(self, texts):
            raise RuntimeError("offline fake provider")

    assert refresh(FailingProvider(), force=True)["failed"] == 3
    with get_db() as conn:
        assert (
            before
            == conn.execute("SELECT * FROM product_embeddings ORDER BY product_id").fetchall()
        )


def test_product_edited_during_inference_is_not_written(catalog):
    class ConcurrentEditProvider(FakeProvider):
        def embed(self, texts):
            vectors = super().embed(texts)
            product_service.update_product(
                "candidate-z", {"description_en": "Changed during inference"}
            )
            return vectors

    result = refresh(ConcurrentEditProvider())
    assert result["changed_during_refresh"] == 1 and result["refreshed"] == 2
    assert refresh(catalog)["refreshed"] == 1


@pytest.mark.parametrize(
    "kind", ["stale", "model", "revision", "preprocessing", "dimension", "zero"]
)
def test_incompatible_candidate_vectors_are_ignored(catalog, kind):
    refresh(catalog)
    with get_db() as conn:
        changes = {
            "stale": ("source_text_hash", "a" * 64),
            "model": ("model", "other-model"),
            "revision": ("model_revision", "other-revision"),
            "preprocessing": ("preprocessing_version", "other-preprocessing"),
        }
        if kind in changes:
            column, value = changes[kind]
            conn.execute(
                f"UPDATE product_embeddings SET {column} = %s WHERE product_id = %s",
                (value, "candidate-z"),
            )
        else:
            vector = [1, 0, 0] if kind == "dimension" else [0, 0]
            conn.execute(
                "UPDATE product_embeddings SET embedding = %s, dimensions = %s "
                "WHERE product_id = %s",
                (Jsonb(vector), len(vector), "candidate-z"),
            )
    assert recommended_ids() == ["candidate-a", "candidate-z"]


def test_missing_table_rolls_back_optional_read_before_public_hydration(catalog):
    with get_db() as conn:
        conn.execute("ALTER TABLE product_embeddings RENAME TO product_embeddings_test_unavailable")
    try:
        assert recommended_ids() == ["candidate-a", "candidate-z"]
        with get_db() as conn:
            assert conn.execute("SELECT 1 AS n").fetchone()["n"] == 1
    finally:
        with get_db() as conn:
            conn.execute(
                "ALTER TABLE product_embeddings_test_unavailable RENAME TO product_embeddings"
            )


def test_missing_extension_uses_python_cosine(catalog, monkeypatch):
    refresh(catalog)
    monkeypatch.setenv("PRODUCT_SIMILARITY_BACKEND", "pgvector")
    get_settings.cache_clear()
    assert recommended_ids() == ["candidate-z", "candidate-a"]


@pytest.mark.skipif(
    os.environ.get("RUN_PGVECTOR_TEST") != "1", reason="Requires disposable pgvector test image"
)
def test_actual_pgvector_agrees_with_python_cosine(catalog, monkeypatch):
    with get_db() as conn:
        conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
    refresh(catalog)
    python_result = recommended_ids()
    with get_db() as conn:
        source = conn.execute("SELECT * FROM products WHERE id = 'embed-source'").fetchone()
        candidates = conn.execute("SELECT * FROM products WHERE id <> 'embed-source'").fetchall()
        python = embeddings.semantic_scores(
            conn, source, candidates, model=MODEL, revision=REVISION, backend="python"
        )

    def no_python_fallback(*args):
        raise AssertionError("The actual pgvector test must execute native SQL cosine")

    monkeypatch.setattr(embeddings, "cosine_similarity", no_python_fallback)
    monkeypatch.setenv("PRODUCT_SIMILARITY_BACKEND", "pgvector")
    get_settings.cache_clear()
    assert recommended_ids() == python_result == ["candidate-z", "candidate-a"]
    with get_db() as conn:
        source = conn.execute("SELECT * FROM products WHERE id = 'embed-source'").fetchone()
        candidates = conn.execute("SELECT * FROM products WHERE id <> 'embed-source'").fetchall()
        vector = embeddings.semantic_scores(
            conn, source, candidates, model=MODEL, revision=REVISION, backend="pgvector"
        )
        assert vector == pytest.approx(python)


def test_semantic_candidate_outside_rule_limit_can_rank_first(catalog):
    for i in range(10):
        product_service.create_product(
            {"id": f"candidate-{i}", "name_en": f"candidate-{i}", "price_cents": 2500, "stock": 0}
        )
    with get_db() as conn:
        conn.execute("UPDATE products SET created_at = '2026-01-01T00:00:00Z'")

    class SelectiveProvider:
        def embed(self, texts):
            return [
                [1, 0] if json.loads(text)["name_en"] in ("embed-source", "candidate-z") else [0, 1]
                for text in texts
            ]

    refresh(SelectiveProvider())
    result = recommendations.recommend_products("embed-source", limit=1)
    assert result["products"][0]["id"] == "candidate-z" and result["total"] == 12


def test_semantic_boost_cannot_move_fallback_above_taxonomy_match(catalog):
    product_service.update_product("embed-source", {"labels": ["gift"]})
    product_service.update_product("candidate-a", {"labels": ["gift"]})
    with get_db() as conn:
        conn.execute("UPDATE products SET category_slug = NULL")
        conn.execute(
            "UPDATE products SET product_type_slug = 'source-type' WHERE id = 'embed-source'"
        )
        conn.execute("UPDATE products SET stock = 5, is_featured = 1 WHERE id = 'candidate-z'")
    refresh(catalog)
    assert recommended_ids() == ["candidate-a", "candidate-z"]


def test_invalid_current_vector_is_repaired_without_force(catalog):
    refresh(catalog)
    with get_db() as conn:
        conn.execute(
            "UPDATE product_embeddings SET embedding = %s WHERE product_id = %s",
            (Jsonb([0, 0]), "candidate-z"),
        )
    assert refresh(catalog)["refreshed"] == 1
    assert recommended_ids() == ["candidate-z", "candidate-a"]
