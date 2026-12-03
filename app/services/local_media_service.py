"""Durable processed media under the existing public static-media volume."""

import os
import tempfile
from pathlib import Path

import structlog

from app.config import get_settings

logger = structlog.get_logger(__name__)


def _unlink_best_effort(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError as exc:
        logger.warning(
            "local_media_cleanup_failed", filename=path.name, error_type=type(exc).__name__
        )


class LocalMediaError(Exception):
    """A complete local media save could not be confirmed."""


def _products_root(static_path: str | None = None) -> Path:
    root = Path(static_path or get_settings().static_file_path).resolve()
    products = (root / "products").resolve()
    if products.parent != root:
        raise LocalMediaError("Invalid local media directory")
    return products


def _target(root: Path, filename: str) -> Path:
    if not filename or Path(filename).name != filename or ".." in filename or chr(92) in filename:
        raise LocalMediaError("Invalid local media filename")
    path = (root / filename).resolve()
    if path.parent != root:
        raise LocalMediaError("Invalid local media target")
    return path


def existing_url(filename: str) -> str | None:
    """Use a retained local derivative when it exists, including owner images."""
    try:
        path = _target(_products_root(), filename)
        return f"/static/products/{filename}" if path.is_file() else None
    except (OSError, LocalMediaError):
        return None


def save_files(files: dict[str, Path]) -> dict[str, str]:
    """Retain processed staging files; read errors remain local-storage failures."""
    try:
        return save_variants({filename: path.read_bytes() for filename, path in files.items()})
    except OSError as exc:
        raise LocalMediaError("Could not retain processed media locally") from exc


def save_variants(variants: dict[str, bytes], static_path: str | None = None) -> dict[str, str]:
    """Stage/sync all variants, then publish without overwriting existing media.

    An idempotent retry may reuse identical files. On failure, remove only files
    published by this attempt; never delete or replace pre-existing content.
    """
    staged: list[tuple[Path, Path]] = []
    published: list[Path] = []
    try:
        root = _products_root(static_path)
        root.mkdir(parents=True, exist_ok=True)
        for filename, data in variants.items():
            target = _target(root, filename)
            if target.exists():
                if not target.is_file() or target.read_bytes() != data:
                    raise LocalMediaError("Local media target already contains different content")
                continue
            with tempfile.NamedTemporaryFile(dir=root, prefix=".media-", delete=False) as handle:
                temporary = Path(handle.name)
                staged.append((temporary, target))
                handle.write(data)
                handle.flush()
                os.fsync(handle.fileno())
        for temporary, target in staged:
            os.link(temporary, target)
            published.append(target)
        directory_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)
        return {filename: f"/static/products/{filename}" for filename in variants}
    except (OSError, LocalMediaError) as exc:
        for path in published:
            _unlink_best_effort(path)
        raise LocalMediaError("Could not save the complete media locally") from exc
    finally:
        for temporary, _ in staged:
            _unlink_best_effort(temporary)
