"""Tests for the disk->R2 media backfill script (scripts/backfill_media_to_r2.py).

Exercises the four properties the design requires (Decision 6 / Task 8.8):

- ``--dry-run`` uploads nothing and rewrites no DB rows,
- a live run is idempotent (a re-run skips rows already on the R2 public base),
- a missing on-disk source file is reported and non-fatal (the run continues),
- external absolute URLs (CSV-imported) are left untouched.

The object store is the in-memory fake backend (``fake_storage`` fixture) — no
live bucket, no credentials. The DB is the per-worker Postgres provisioned by the
root conftest; ``static_file_path`` is redirected to a tmp dir so the "on-disk"
source files are real files the script can read.
"""

import importlib
import json
import os
import stat
import sys
from pathlib import Path

import psycopg
import pytest

from app.config import get_settings
from app.database import get_db
from app.services import product_service

backfill_module = importlib.import_module("scripts.backfill_media_to_r2")

_R2_PUBLIC_BASE = "https://cdn.test.example"


@pytest.fixture()
def static_root(tmp_path, monkeypatch, db):
    """Redirect ``static_file_path`` to a tmp dir and return the products root.

    Depends on ``db`` so the psycopg pool is initialized (``app`` fixture) before
    the backfill runs ``get_db()``.
    """
    settings = get_settings()
    monkeypatch.setattr(settings, "static_file_path", str(tmp_path))
    products_dir = tmp_path / "products"
    products_dir.mkdir(parents=True, exist_ok=True)
    return products_dir


@pytest.fixture()
def seeded_image(fake_storage, static_root):
    """Seed one product + one image row with /static URLs and on-disk files.

    Returns the image id and the three (column, filename, static_url) tuples so
    tests can assert what got uploaded/rewritten.
    """
    product_service.create_product(
        {"id": "backfill-prod", "name_en": "Backfill", "price_cents": 1000, "stock": 1}
    )
    image_id = "a" * 32
    variants = {
        "image_url": f"backfill-prod_{image_id}.webp",
        "thumbnail_url": f"backfill-prod_{image_id}_thumb.webp",
        "zoom_url": f"backfill-prod_{image_id}_zoom.webp",
    }
    for filename in variants.values():
        (static_root / filename).write_bytes(b"webp-bytes-" + filename.encode())

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO product_images (
                id, product_id, image_url, thumbnail_url, zoom_url, sort_order, is_primary
            ) VALUES (%s, %s, %s, %s, %s, 0, 1)
            """,
            (
                image_id,
                "backfill-prod",
                f"/static/products/{variants['image_url']}",
                f"/static/products/{variants['thumbnail_url']}",
                f"/static/products/{variants['zoom_url']}",
            ),
        )
    return image_id, variants


def _image_row(image_id: str) -> dict:
    with get_db() as conn:
        row = conn.execute(
            "SELECT image_url, thumbnail_url, zoom_url FROM product_images WHERE id = %s",
            (image_id,),
        ).fetchone()
    return dict(row)


def test_dry_run_makes_no_changes(seeded_image, fake_storage, tmp_path):
    image_id, _variants = seeded_image
    log_path = tmp_path / "rewrites.jsonl"

    summary = backfill_module.backfill(dry_run=True, rewrite_log_path=log_path)

    # Reports what it would do, but uploads nothing and rewrites no DB rows.
    assert summary.uploaded == 3
    assert fake_storage.objects == {}
    assert not log_path.exists()
    row = _image_row(image_id)
    assert row["image_url"].startswith("/static/products/")
    assert row["thumbnail_url"].startswith("/static/products/")
    assert row["zoom_url"].startswith("/static/products/")


def test_dry_run_needs_no_r2_config(seeded_image, static_root, tmp_path, monkeypatch):
    """Dry-run must not require R2 config (the script doc says it never touches R2).

    With ``R2_PUBLIC_BASE_URL`` unset, public_url() raises StorageConfigError; a
    dry-run must still succeed (it only reports would-be uploads, no real URL).
    """
    from app.services import object_storage_service

    image_id, _variants = seeded_image
    # Reset any injected backend and clear the public base so public_url() would
    # raise if the dry-run path tried to resolve a real URL.
    object_storage_service.set_backend(None)
    settings = get_settings()
    monkeypatch.setattr(settings, "r2_public_base_url", "", raising=False)
    log_path = tmp_path / "rewrites.jsonl"

    summary = backfill_module.backfill(dry_run=True, rewrite_log_path=log_path)

    assert summary.uploaded == 3
    assert summary.errors == 0
    assert not log_path.exists()
    row = _image_row(image_id)
    assert row["image_url"].startswith("/static/products/")


def test_live_run_uploads_and_rewrites(seeded_image, fake_storage, tmp_path):
    image_id, variants = seeded_image
    log_path = tmp_path / "rewrites.jsonl"

    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)

    assert summary.uploaded == 3
    # Objects landed in R2 under products/<stem> keys and DB rows now point at R2.
    for filename in variants.values():
        assert f"products/{filename}" in fake_storage.objects
    row = _image_row(image_id)
    assert row["image_url"] == f"{_R2_PUBLIC_BASE}/products/{variants['image_url']}"
    assert row["zoom_url"] == f"{_R2_PUBLIC_BASE}/products/{variants['zoom_url']}"
    # A rewrite log was written for rollback reverse-mapping.
    assert log_path.exists()
    assert log_path.read_text().count("\n") == 3


def test_re_run_is_idempotent(seeded_image, fake_storage, tmp_path):
    image_id, _variants = seeded_image
    log_path = tmp_path / "rewrites.jsonl"

    backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    row_after_first = _image_row(image_id)

    # Second run: every row already points at R2, so nothing is uploaded/rewritten.
    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)

    assert summary.uploaded == 0
    assert summary.skipped_already_r2 == 3
    assert _image_row(image_id) == row_after_first


def test_missing_source_file_is_reported_not_fatal(fake_storage, static_root, tmp_path):
    """A /static URL whose file is absent is counted and skipped; the run continues."""
    product_service.create_product(
        {"id": "missing-prod", "name_en": "Missing", "price_cents": 1000, "stock": 1}
    )
    image_id = "b" * 32
    present = f"missing-prod_{image_id}.webp"
    (static_root / present).write_bytes(b"present")
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO product_images (
                id, product_id, image_url, thumbnail_url, zoom_url, sort_order, is_primary
            ) VALUES (%s, %s, %s, %s, %s, 0, 1)
            """,
            (
                image_id,
                "missing-prod",
                f"/static/products/{present}",
                f"/static/products/missing-prod_{image_id}_thumb.webp",  # no file on disk
                None,
            ),
        )

    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=tmp_path / "log.jsonl")

    # The present file uploaded; the missing thumbnail is reported, not fatal.
    assert summary.uploaded == 1
    assert summary.missing_files == 1
    assert f"products/{present}" in fake_storage.objects
    row = _image_row(image_id)
    assert row["image_url"] == f"{_R2_PUBLIC_BASE}/products/{present}"
    # The missing-file column was left untouched (still /static).
    assert row["thumbnail_url"].startswith("/static/products/")


def test_external_urls_are_untouched(fake_storage, static_root, tmp_path):
    """Absolute external URLs (CSV-imported) are skipped and never rewritten."""
    product_service.create_product(
        {"id": "external-prod", "name_en": "External", "price_cents": 1000, "stock": 1}
    )
    image_id = "c" * 32
    external_main = "https://images.other-cdn.example/legacy/photo.jpg"
    external_thumb = "https://images.other-cdn.example/legacy/photo_thumb.jpg"
    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO product_images (
                id, product_id, image_url, thumbnail_url, zoom_url, sort_order, is_primary
            ) VALUES (%s, %s, %s, %s, %s, 0, 1)
            """,
            (image_id, "external-prod", external_main, external_thumb, None),
        )

    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=tmp_path / "log.jsonl")

    assert summary.uploaded == 0
    assert summary.skipped_external == 2
    assert fake_storage.objects == {}
    row = _image_row(image_id)
    assert row["image_url"] == external_main
    assert row["thumbnail_url"] == external_thumb


def test_derived_about_and_home_images_upload_without_db_rewrites(
    fake_storage, static_root, tmp_path
):
    about_image_id = "d" * 32
    home_image_id = "e" * 32
    about_filename = f"about-hero_{about_image_id}.webp"
    (static_root / about_filename).write_bytes(b"about-hero")

    with get_db() as conn:
        home_item_id = conn.execute("SELECT id FROM home_items ORDER BY id LIMIT 1").fetchone()[
            "id"
        ]
        conn.execute(
            "UPDATE about_sections SET image_id = %s WHERE slug = 'hero'",
            (about_image_id,),
        )
        conn.execute(
            "UPDATE home_items SET image_id = %s WHERE id = %s",
            (home_image_id, home_item_id),
        )

    home_filename = f"home-item-{home_item_id}_{home_image_id}.webp"
    (static_root / home_filename).write_bytes(b"home-item")

    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=tmp_path / "log.jsonl")

    assert summary.uploaded == 2
    assert f"products/{about_filename}" in fake_storage.objects
    assert f"products/{home_filename}" in fake_storage.objects


def test_force_reuploads_site_media_rows_already_pointing_at_r2(
    fake_storage, static_root, tmp_path
):
    image_id = "f" * 32
    variants = {
        "image_url": f"site-media-home-hero_{image_id}.webp",
        "thumbnail_url": f"site-media-home-hero_{image_id}_thumb.webp",
        "zoom_url": f"site-media-home-hero_{image_id}_zoom.webp",
    }
    for filename in variants.values():
        (static_root / filename).write_bytes(b"site-media-" + filename.encode())

    with get_db() as conn:
        conn.execute(
            """
            INSERT INTO site_media_assets (key, image_id, image_url, thumbnail_url, zoom_url)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (key) DO UPDATE
            SET image_id = EXCLUDED.image_id,
                image_url = EXCLUDED.image_url,
                thumbnail_url = EXCLUDED.thumbnail_url,
                zoom_url = EXCLUDED.zoom_url
            """,
            (
                "home_hero",
                image_id,
                f"{_R2_PUBLIC_BASE}/products/{variants['image_url']}",
                f"{_R2_PUBLIC_BASE}/products/{variants['thumbnail_url']}",
                f"{_R2_PUBLIC_BASE}/products/{variants['zoom_url']}",
            ),
        )

    summary = backfill_module.backfill(
        dry_run=False,
        rewrite_log_path=tmp_path / "log.jsonl",
        force=True,
    )

    assert summary.uploaded == 3
    for filename in variants.values():
        assert f"products/{filename}" in fake_storage.objects

    with get_db() as conn:
        row = conn.execute(
            "SELECT image_url, thumbnail_url, zoom_url FROM site_media_assets "
            "WHERE key = 'home_hero'"
        ).fetchone()

    assert row["image_url"] == f"{_R2_PUBLIC_BASE}/products/{variants['image_url']}"
    assert row["thumbnail_url"] == f"{_R2_PUBLIC_BASE}/products/{variants['thumbnail_url']}"
    assert row["zoom_url"] == f"{_R2_PUBLIC_BASE}/products/{variants['zoom_url']}"


def _records(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


def test_invalid_log_destination_aborts_before_upload(seeded_image, fake_storage, tmp_path):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)

    with pytest.raises(backfill_module.RewriteLogError, match="prepare rewrite log"):
        backfill_module.backfill(
            dry_run=False, rewrite_log_path=tmp_path / "missing-directory/log.jsonl"
        )

    assert fake_storage.objects == {}
    assert _image_row(image_id) == original_row


def test_unwritable_log_aborts_before_upload(seeded_image, fake_storage, tmp_path, monkeypatch):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)
    log_path = tmp_path / "log.jsonl"
    original_open = Path.open

    def denied_open(path, *args, **kwargs):
        if path == log_path:
            raise PermissionError("injected permission denial")
        return original_open(path, *args, **kwargs)

    monkeypatch.setattr(Path, "open", denied_open)
    with pytest.raises(backfill_module.RewriteLogError, match="permission denial"):
        backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)

    assert fake_storage.objects == {}
    assert _image_row(image_id) == original_row


@pytest.mark.parametrize(
    "contents",
    [b'{"recorded_at":', b"{}\n", b"[]\n", b"\xff\n"],
    ids=["incomplete-tail", "missing-fields", "not-an-object", "invalid-utf8"],
)
def test_invalid_existing_log_is_preserved_and_blocks_work(
    seeded_image, fake_storage, tmp_path, contents
):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)
    log_path = tmp_path / "log.jsonl"
    log_path.write_bytes(contents)

    with pytest.raises(backfill_module.RewriteLogError, match="Invalid rewrite log"):
        backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)

    assert log_path.read_bytes() == contents
    assert fake_storage.objects == {}
    assert _image_row(image_id) == original_row


def test_dry_run_does_not_open_invalid_log(seeded_image, fake_storage, tmp_path):
    log_path = tmp_path / "log.jsonl"
    contents = b"incomplete recovery evidence"
    log_path.write_bytes(contents)

    summary = backfill_module.backfill(dry_run=True, rewrite_log_path=log_path)

    assert summary.uploaded == 3
    assert fake_storage.objects == {}
    assert log_path.read_bytes() == contents


def test_preflight_sync_failure_aborts_before_upload(
    seeded_image, fake_storage, tmp_path, monkeypatch
):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)

    def fail_sync(fd):
        raise OSError("injected preflight sync failure")

    monkeypatch.setattr(backfill_module.os, "fsync", fail_sync)
    with pytest.raises(backfill_module.RewriteLogError, match="preflight sync failure"):
        backfill_module.backfill(dry_run=False, rewrite_log_path=tmp_path / "log.jsonl")

    assert fake_storage.objects == {}
    assert _image_row(image_id) == original_row


def test_mid_run_sync_failure_rolls_back_current_url_and_retry_keeps_recovery(
    seeded_image, tmp_path, monkeypatch
):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)
    log_path = tmp_path / "log.jsonl"
    real_sync = os.fsync
    record_syncs = 0

    def fail_second_record_sync(fd):
        nonlocal record_syncs
        info = os.fstat(fd)
        if stat.S_ISREG(info.st_mode) and info.st_size:
            record_syncs += 1
            if record_syncs == 2:
                raise OSError("injected mid-run sync failure")
        real_sync(fd)

    with monkeypatch.context() as patch:
        patch.setattr(backfill_module.os, "fsync", fail_second_record_sync)
        with pytest.raises(backfill_module.RewriteLogError, match="mid-run sync failure"):
            backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)

    row_after_failure = _image_row(image_id)
    assert row_after_failure["image_url"].startswith(_R2_PUBLIC_BASE)
    assert row_after_failure["thumbnail_url"] == original_row["thumbnail_url"]
    assert row_after_failure["zoom_url"] == original_row["zoom_url"]
    # A fully written attempt may survive even though its DB transaction rolled back.
    retained = log_path.read_bytes()
    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    assert summary.skipped_already_r2 == 1
    assert summary.uploaded == 2
    assert log_path.read_bytes().startswith(retained)
    records = _records(log_path)
    assert len(records) == 4
    final_row = _image_row(image_id)
    for column, value in final_row.items():
        assert any(
            entry["column"] == column
            and entry["old_url"] == original_row[column]
            and entry["new_url"] == value
            for entry in records
        )


def test_partial_append_rolls_back_and_requires_log_review_before_retry(
    seeded_image, fake_storage, tmp_path, monkeypatch
):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)
    log_path = tmp_path / "log.jsonl"
    real_enter = backfill_module._RewriteLog.__enter__

    class PartialWriteHandle:
        def __init__(self, handle):
            self.handle = handle
            self.writes = 0

        def __getattr__(self, name):
            return getattr(self.handle, name)

        def write(self, data):
            self.writes += 1
            if self.writes == 2:
                self.handle.write(data[:10])
                self.handle.flush()
                raise OSError("injected disk full during append")
            return self.handle.write(data)

    def enter_with_partial_write(log):
        result = real_enter(log)
        log._handle = PartialWriteHandle(log._handle)
        return result

    with monkeypatch.context() as patch:
        patch.setattr(backfill_module._RewriteLog, "__enter__", enter_with_partial_write)
        with pytest.raises(backfill_module.RewriteLogError, match="disk full"):
            backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)

    row = _image_row(image_id)
    assert row["image_url"].startswith(_R2_PUBLIC_BASE)
    assert row["thumbnail_url"] == original_row["thumbnail_url"]
    evidence = log_path.read_bytes()
    uploaded = dict(fake_storage.objects)
    with pytest.raises(backfill_module.RewriteLogError, match="line 2"):
        backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    assert log_path.read_bytes() == evidence
    assert fake_storage.objects == uploaded
    assert _image_row(image_id) == row

    # Simulate operator review: preserve all evidence before removing the partial tail.
    (tmp_path / "retained-failed-log.jsonl").write_bytes(evidence)
    log_path.write_bytes(evidence[: evidence.rfind(b"\n") + 1])
    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    assert summary.skipped_already_r2 == 1
    assert summary.uploaded == 2
    assert len(_records(log_path)) == 3


def test_durable_record_survives_commit_failure_and_retry(seeded_image, tmp_path, monkeypatch):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)
    log_path = tmp_path / "log.jsonl"
    real_record = backfill_module._RewriteLog.record
    real_commit = psycopg.Connection.commit
    fail_commit = False

    def record_then_arm_commit_failure(log, **kwargs):
        nonlocal fail_commit
        real_record(log, **kwargs)
        # A separate connection cannot see the URL change before commit.
        assert _image_row(image_id) == original_row
        fail_commit = True

    def failing_commit(conn):
        nonlocal fail_commit
        if fail_commit:
            fail_commit = False
            raise psycopg.OperationalError("injected commit failure")
        return real_commit(conn)

    with monkeypatch.context() as patch:
        patch.setattr(backfill_module._RewriteLog, "record", record_then_arm_commit_failure)
        patch.setattr(psycopg.Connection, "commit", failing_commit)
        with pytest.raises(psycopg.OperationalError, match="commit failure"):
            backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)

    assert _image_row(image_id) == original_row
    attempted = _records(log_path)
    assert len(attempted) == 1
    # The documented conditional rollback must ignore the uncommitted attempt.
    with get_db() as conn:
        cursor = conn.execute(
            "UPDATE product_images SET image_url = %s WHERE id = %s AND image_url = %s",
            (attempted[0]["old_url"], image_id, attempted[0]["new_url"]),
        )
        assert cursor.rowcount == 0
    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    assert summary.uploaded == 3
    assert len(_records(log_path)) == 4


def test_sync_happens_before_each_commit(seeded_image, tmp_path, monkeypatch):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)
    real_sync = os.fsync
    real_commit = psycopg.Connection.commit
    durable_records = []
    sync_kinds = []
    log_path = tmp_path / "log.jsonl"

    def observe_sync(fd):
        real_sync(fd)
        info = os.fstat(fd)
        sync_kinds.append("directory" if stat.S_ISDIR(info.st_mode) else "file")
        if stat.S_ISREG(info.st_mode) and info.st_size:
            durable_records[:] = _records(log_path)

    def observe_commit(conn):
        row = conn.execute(
            "SELECT image_url, thumbnail_url, zoom_url FROM product_images WHERE id = %s",
            (image_id,),
        ).fetchone()
        if row:
            for column, value in row.items():
                if value != original_row[column]:
                    assert any(
                        entry["column"] == column and entry["new_url"] == value
                        for entry in durable_records
                    ), "A URL committed without a durably synced recovery mapping"
        return real_commit(conn)

    monkeypatch.setattr(backfill_module.os, "fsync", observe_sync)
    monkeypatch.setattr(psycopg.Connection, "commit", observe_commit)
    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    assert summary.uploaded == 3
    assert len(durable_records) == 3
    assert sync_kinds[:2] == ["file", "directory"]


@pytest.mark.parametrize("remove_row", [False, True], ids=["newer-url", "deleted-row"])
def test_concurrent_change_is_reported_without_overwrite_or_false_record(
    seeded_image, fake_storage, tmp_path, monkeypatch, remove_row
):
    image_id, _ = seeded_image
    log_path = tmp_path / "log.jsonl"
    real_upload = fake_storage.put_object
    changed = False
    replacement_url = "https://newer.example/image.webp"

    def upload_then_change_row(key, data, content_type):
        nonlocal changed
        real_upload(key, data, content_type)
        if not changed:
            changed = True
            with get_db() as conn:
                if remove_row:
                    conn.execute("DELETE FROM product_images WHERE id = %s", (image_id,))
                else:
                    conn.execute(
                        "UPDATE product_images SET image_url = %s WHERE id = %s",
                        (replacement_url, image_id),
                    )

    monkeypatch.setattr(fake_storage, "put_object", upload_then_change_row)
    summary = backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    records = _records(log_path)
    if remove_row:
        assert summary.errors == 3
        assert records == []
    else:
        assert summary.errors == 1
        assert _image_row(image_id)["image_url"] == replacement_url
        assert all(entry["column"] != "image_url" for entry in records)


@pytest.mark.parametrize("current_state", ["r2", "old", "newer", "deleted"])
def test_documented_conditional_recovery_preserves_later_edits(
    seeded_image, tmp_path, current_state
):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)
    log_path = tmp_path / "log.jsonl"
    backfill_module.backfill(dry_run=False, rewrite_log_path=log_path)
    record = next(entry for entry in _records(log_path) if entry["column"] == "image_url")
    with get_db() as conn:
        if current_state == "deleted":
            conn.execute("DELETE FROM product_images WHERE id = %s", (image_id,))
        elif current_state in ("old", "newer"):
            value = original_row["image_url"] if current_state == "old" else "https://newer.example"
            conn.execute(
                "UPDATE product_images SET image_url = %s WHERE id = %s", (value, image_id)
            )
        cursor = conn.execute(
            "UPDATE product_images SET image_url = %s WHERE id = %s AND image_url = %s",
            (record["old_url"], image_id, record["new_url"]),
        )
        assert cursor.rowcount == (1 if current_state == "r2" else 0)
        row = conn.execute(
            "SELECT image_url FROM product_images WHERE id = %s", (image_id,)
        ).fetchone()
    if current_state == "deleted":
        assert row is None
    elif current_state == "newer":
        assert row["image_url"] == "https://newer.example"
    else:
        assert row["image_url"] == original_row["image_url"]


@pytest.fixture()
def cli_args(tmp_path, monkeypatch):
    log_path = tmp_path / "cli-log.jsonl"
    monkeypatch.setattr(sys, "argv", ["backfill_media_to_r2.py", "--rewrite-log", str(log_path)])
    # Service fixtures already own a migrated test pool. Leave its lifecycle to them.
    monkeypatch.setattr(backfill_module, "init_db", lambda *args, **kwargs: None)
    monkeypatch.setattr(backfill_module, "close_db", lambda: None)
    return log_path


def test_cli_returns_failure_for_upload_errors(
    seeded_image, fake_storage, cli_args, monkeypatch, capsys
):
    image_id, _ = seeded_image
    original_row = _image_row(image_id)

    def fail_upload(*args):
        raise backfill_module.object_storage_service.MediaStorageError("injected upload failure")

    monkeypatch.setattr(fake_storage, "put_object", fail_upload)
    assert backfill_module.main() == 1
    assert "errors             : 3" in capsys.readouterr().out
    assert _image_row(image_id) == original_row
    assert _records(cli_args) == []


def test_cli_returns_success_for_completed_migration(seeded_image, cli_args, capsys):
    assert backfill_module.main() == 0
    assert "uploaded/rewritten : 3" in capsys.readouterr().out
    assert len(_records(cli_args)) == 3


def test_cli_missing_files_remain_nonfatal(seeded_image, static_root, cli_args, capsys):
    image_id, variants = seeded_image
    (static_root / variants["thumbnail_url"]).unlink()
    assert backfill_module.main() == 0
    output = capsys.readouterr().out
    # Content seed restoration prevents image IDs from earlier tests leaking here.
    assert "missing files      : 1" in output
    assert variants["thumbnail_url"] in output
    assert _image_row(image_id)["thumbnail_url"].startswith("/static/products/")


def test_cli_log_failure_reports_abort_without_uploads(
    seeded_image, fake_storage, cli_args, monkeypatch, capsys
):
    cli_args.write_text("partial record")
    assert backfill_module.main() == 1
    assert "Backfill aborted: Invalid rewrite log" in capsys.readouterr().err
    assert fake_storage.objects == {}


def test_cli_db_failure_reports_abort_and_closes_pool(cli_args, monkeypatch, capsys):
    closed = []

    def fail_init(*args, **kwargs):
        raise psycopg.OperationalError("injected database failure")

    monkeypatch.setattr(backfill_module, "init_db", fail_init)
    monkeypatch.setattr(backfill_module, "close_db", lambda: closed.append(True))
    assert backfill_module.main() == 1
    assert "Backfill aborted: injected database failure" in capsys.readouterr().err
    assert closed == [True]
