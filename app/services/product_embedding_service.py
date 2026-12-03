"""Model-independent product text identity and validated vector similarity."""

import hashlib
import json
import math
import unicodedata
from collections.abc import Sequence
from typing import Protocol

import psycopg
import structlog
from psycopg.types.json import Jsonb

from app.database import DbConnection, get_db, require_row

logger = structlog.get_logger(__name__)

PREPROCESSING_VERSION = "product-text-v1"
SOURCE_FIELDS = (
    "name_en",
    "name_bg",
    "description_en",
    "description_bg",
    "product_type_slug",
    "category_slug",
    "materials",
)


def _normalize_text(value: str | None) -> str:
    return " ".join(unicodedata.normalize("NFC", value or "").split())


def build_source_text(product: dict, label_slugs: Sequence[str]) -> str:
    """Canonical bilingual source; operational/customer fields do not participate."""
    fields: dict[str, str | list[str]] = {
        name: _normalize_text(product.get(name)) for name in SOURCE_FIELDS
    }
    fields["labels"] = sorted({_normalize_text(slug) for slug in label_slugs if slug.strip()})
    return json.dumps(fields, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def source_text_hash(source_text: str) -> str:
    return hashlib.sha256(source_text.encode("utf-8")).hexdigest()


def embedding_is_current(
    record: dict,
    source_text: str,
    *,
    model: str,
    revision: str,
    preprocessing_version: str = PREPROCESSING_VERSION,
) -> bool:
    return (
        record.get("model") == model
        and record.get("model_revision") == revision
        and record.get("preprocessing_version") == preprocessing_version
        and record.get("source_text_hash") == source_text_hash(source_text)
    )


def validate_vector(vector: Sequence[float]) -> tuple[float, ...]:
    if not vector:
        raise ValueError("Embedding vector must not be empty")
    if any(isinstance(value, bool) or not isinstance(value, (int, float)) for value in vector):
        raise ValueError("Embedding vector must contain real numbers")
    values = tuple(float(value) for value in vector)
    if not all(math.isfinite(value) for value in values):
        raise ValueError("Embedding vector must be finite")
    norm = math.hypot(*values)
    if not math.isfinite(norm) or norm == 0:
        raise ValueError("Embedding vector must have a finite nonzero norm")
    return values


def cosine_similarity(left: Sequence[float], right: Sequence[float]) -> float:
    left, right = validate_vector(left), validate_vector(right)
    if len(left) != len(right):
        raise ValueError("Embedding dimensions do not match")
    left_norm, right_norm = math.hypot(*left), math.hypot(*right)
    cosine = math.fsum((a / left_norm) * (b / right_norm) for a, b in zip(left, right))
    return min(1.0, max(-1.0, cosine))


class EmbeddingProvider(Protocol):
    def embed(self, texts: Sequence[str]) -> Sequence[Sequence[float]]: ...


def _labels(conn: DbConnection, product_ids: Sequence[str]) -> dict[str, list[str]]:
    labels: dict[str, list[str]] = {product_id: [] for product_id in product_ids}
    for row in conn.execute(
        "SELECT product_id, label_slug FROM product_label_assignments "
        "WHERE product_id = ANY(%s) ORDER BY product_id, label_slug",
        (list(product_ids),),
    ).fetchall():
        labels[row["product_id"]].append(row["label_slug"])
    return labels


def _records(conn: DbConnection, product_ids: Sequence[str], model: str, revision: str) -> dict:
    return {
        row["product_id"]: row
        for row in conn.execute(
            "SELECT * FROM product_embeddings WHERE product_id = ANY(%s) "
            "AND model = %s AND model_revision = %s AND preprocessing_version = %s",
            (list(product_ids), model, revision, PREPROCESSING_VERSION),
        ).fetchall()
    }


def refresh_embeddings(
    provider: EmbeddingProvider | None,
    *,
    model: str,
    revision: str,
    product_ids: Sequence[str] | None = None,
    batch_size: int = 32,
    dry_run: bool = False,
    force: bool = False,
) -> dict[str, int]:
    """Repeatable maintenance; release the read transaction before inference."""
    if not model or not revision or not 1 <= batch_size <= 128:
        raise ValueError("Model/revision and a batch size between 1 and 128 are required")
    with get_db() as conn:
        if product_ids is None:
            product_ids = [
                row["id"]
                for row in conn.execute(
                    'SELECT id FROM products WHERE is_active = 1 ORDER BY id COLLATE "C"'
                ).fetchall()
            ]
    product_ids = list(dict.fromkeys(product_ids))
    stats = {
        key: 0
        for key in (
            "scanned",
            "pending",
            "refreshed",
            "unchanged",
            "missing",
            "failed",
            "changed_during_refresh",
        )
    }
    for start in range(0, len(product_ids), batch_size):
        batch_ids = product_ids[start : start + batch_size]
        with get_db() as conn:
            products = conn.execute(
                "SELECT * FROM products WHERE is_active = 1 AND id = ANY(%s)", (batch_ids,)
            ).fetchall()
            labels, records = _labels(conn, batch_ids), _records(conn, batch_ids, model, revision)
            pending = []
            for product in products:
                source = build_source_text(product, labels[product["id"]])
                record = records.get(product["id"])
                current = (
                    not force
                    and record
                    and embedding_is_current(record, source, model=model, revision=revision)
                )
                if current and record is not None:
                    try:
                        current = len(validate_vector(record["embedding"])) == record["dimensions"]
                    except (TypeError, ValueError):
                        current = False
                if current:
                    stats["unchanged"] += 1
                else:
                    pending.append((product["id"], source))
        stats["scanned"] += len(batch_ids)
        stats["missing"] += len(batch_ids) - len(products)
        stats["pending"] += len(pending)
        if not pending or dry_run:
            continue
        try:
            if provider is None:
                raise RuntimeError("Embedding provider is unavailable")
            generated = list(provider.embed([source for _, source in pending]))
            if len(generated) != len(pending):
                raise ValueError("Provider returned an unexpected number of vectors")
            vectors = [validate_vector(vector) for vector in generated]
            if len({len(vector) for vector in vectors}) != 1:
                raise ValueError("Provider returned inconsistent dimensions")
        except Exception:
            logger.exception("Product embedding generation failed", batch_size=len(pending))
            stats["failed"] += len(pending)
            continue
        with get_db() as conn:
            for (product_id, source), vector in zip(pending, vectors):
                current_product = conn.execute(
                    "SELECT * FROM products WHERE id = %s AND is_active = 1 FOR UPDATE",
                    (product_id,),
                ).fetchone()
                current_labels = _labels(conn, [product_id])[product_id]
                if (
                    current_product is None
                    or build_source_text(current_product, current_labels) != source
                ):
                    stats["changed_during_refresh"] += 1
                    continue
                conn.execute(
                    """INSERT INTO product_embeddings
                    (product_id, model, model_revision, preprocessing_version,
                     dimensions, embedding, source_text_hash)
                    VALUES (%s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (product_id, model, model_revision, preprocessing_version)
                    DO UPDATE SET dimensions = EXCLUDED.dimensions,
                        embedding = EXCLUDED.embedding,
                        source_text_hash = EXCLUDED.source_text_hash,
                        refreshed_at = CURRENT_TIMESTAMP""",
                    (
                        product_id,
                        model,
                        revision,
                        PREPROCESSING_VERSION,
                        len(vector),
                        Jsonb(list(vector)),
                        source_text_hash(source),
                    ),
                )
                stats["refreshed"] += 1
    return stats


def semantic_scores(
    conn: DbConnection,
    source: dict,
    candidates: Sequence[dict],
    *,
    model: str,
    revision: str,
    backend: str = "auto",
) -> dict[str, float]:
    """Optional read isolated by savepoints; never imports an inference runtime."""
    try:
        with conn.transaction():
            products = [source, *candidates]
            product_ids = [product["id"] for product in products]
            labels = _labels(conn, product_ids)
            records = _records(conn, product_ids, model, revision)
            compatible = {}
            for product in products:
                record = records.get(product["id"])
                if record is None or not embedding_is_current(
                    record,
                    build_source_text(product, labels[product["id"]]),
                    model=model,
                    revision=revision,
                ):
                    continue
                try:
                    vector = validate_vector(record["embedding"])
                    if record["dimensions"] == len(vector):
                        compatible[product["id"]] = vector
                except (TypeError, ValueError):
                    continue
            selected = compatible.pop(source["id"], None)
            if selected is None:
                return {}
            compatible = {
                pid: vector for pid, vector in compatible.items() if len(vector) == len(selected)
            }
            if not compatible:
                return {}
            if backend != "python":
                try:
                    with conn.transaction():
                        available = require_row(
                            conn.execute(
                                "SELECT EXISTS(SELECT 1 FROM pg_extension "
                                "WHERE extname = 'vector') AS available"
                            ).fetchone()
                        )["available"]
                        if available:
                            rows = conn.execute(
                                "SELECT product_id, "
                                "1 - ((embedding::text)::vector <=> %s::vector) AS cosine "
                                "FROM product_embeddings WHERE product_id = ANY(%s) AND model = %s "
                                "AND model_revision = %s AND preprocessing_version = %s",
                                (
                                    json.dumps(selected),
                                    list(compatible),
                                    model,
                                    revision,
                                    PREPROCESSING_VERSION,
                                ),
                            ).fetchall()
                            return {
                                row["product_id"]: max(0.0, min(1.0, float(row["cosine"])))
                                for row in rows
                            }
                except (psycopg.Error, ValueError, TypeError):
                    logger.warning("pgvector comparison unavailable; using Python cosine")
            return {
                pid: max(0.0, cosine_similarity(selected, vector))
                for pid, vector in compatible.items()
            }
    except (psycopg.Error, ValueError, TypeError):
        logger.warning("Product embeddings unavailable; using rule-only recommendations")
        return {}
