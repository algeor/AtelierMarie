"""Optional local inference, imported only by catalog maintenance."""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from sentence_transformers import SentenceTransformer


class LocalEmbeddingProvider:
    def __init__(self, model: str, revision: str) -> None:
        self._model, self._revision = model, revision
        self._encoder: SentenceTransformer | None = None

    def embed(self, texts: Sequence[str]) -> list[list[float]]:
        if self._encoder is None:
            # Unchanged backfills do not even load the optional model/runtime.
            from sentence_transformers import SentenceTransformer

            self._encoder = SentenceTransformer(self._model, revision=self._revision, device="cpu")
        vectors = self._encoder.encode(
            list(texts),
            normalize_embeddings=True,
            show_progress_bar=False,
            convert_to_numpy=True,
        )
        return [vector.tolist() for vector in vectors]
