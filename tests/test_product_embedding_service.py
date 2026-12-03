"""Known text/vector cases; no provider, model download or database required."""

import pytest

from app.services import product_embedding_service as embeddings


def test_source_hash_is_canonical_bilingual_and_excludes_operational_fields():
    product = {
        "name_en": "Café  Candle",
        "name_bg": "Свещ",
        "description_en": "Soft  scent",
        "description_bg": "Нежен аромат",
        "product_type_slug": "candles",
        "category_slug": "medium",
        "materials": "Soy",
    }
    first = embeddings.build_source_text(product, ["gift", "winter", "gift"])
    same = embeddings.build_source_text(
        {
            **product,
            "name_en": "Café Candle",
            "stock": 0,
            "price_cents": 1234,
            "safety_warnings_en": "Keep safe",
        },
        ["winter", "gift"],
    )
    assert first == same
    assert "Свещ" in first and "Нежен аромат" in first
    assert embeddings.source_text_hash(first) == embeddings.source_text_hash(same)


@pytest.mark.parametrize("field", embeddings.SOURCE_FIELDS)
def test_each_source_field_changes_the_hash(field):
    original = embeddings.build_source_text({}, [])
    changed = embeddings.build_source_text({field: "changed"}, [])
    assert embeddings.source_text_hash(original) != embeddings.source_text_hash(changed)


def test_label_change_changes_hash_and_identity_requires_all_metadata():
    source = embeddings.build_source_text({"name_en": "Candle"}, ["gift"])
    record = {
        "model": "fake-model",
        "model_revision": "v1",
        "preprocessing_version": embeddings.PREPROCESSING_VERSION,
        "source_text_hash": embeddings.source_text_hash(source),
    }
    assert embeddings.embedding_is_current(record, source, model="fake-model", revision="v1")
    for field in record:
        assert not embeddings.embedding_is_current(
            {**record, field: "different"}, source, model="fake-model", revision="v1"
        )
    changed = embeddings.build_source_text({"name_en": "Candle"}, ["winter"])
    assert not embeddings.embedding_is_current(record, changed, model="fake-model", revision="v1")


def test_cosine_has_known_ordering_and_is_scale_independent():
    assert embeddings.cosine_similarity([1, 0], [2, 0]) == 1
    assert embeddings.cosine_similarity([1, 0], [0, 1]) == 0
    assert embeddings.cosine_similarity([1, 0], [-1, 0]) == -1
    assert embeddings.cosine_similarity([1, 1], [3, 3]) == pytest.approx(1)


@pytest.mark.parametrize("vector", [[], [0, 0], [float("nan")], [float("inf")], [True], ["bad"]])
def test_invalid_vectors_are_rejected(vector):
    with pytest.raises(ValueError):
        embeddings.validate_vector(vector)


def test_incompatible_dimensions_are_rejected():
    with pytest.raises(ValueError, match="dimensions"):
        embeddings.cosine_similarity([1], [1, 0])
