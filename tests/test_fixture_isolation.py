"""Regression coverage for restoring editable migration seeds between tests."""

import psycopg
from psycopg import sql
from psycopg.rows import dict_row

from app.database import get_db
from conftest import _restore_content_seed_rows


def test_content_reset_restores_edits_deletions_additions_and_item_sequences(
    db, worker_database_url, _content_seed_rows
):
    with get_db() as conn:
        conn.execute(
            "UPDATE about_sections SET heading_bg = NULL, is_published = 0, "
            "image_id = 'test-image' WHERE slug = 'hero'"
        )
        conn.execute(
            "DELETE FROM about_items WHERE id = %s", (_content_seed_rows["about_items"][0]["id"],)
        )
        conn.execute(
            "INSERT INTO about_items (section, title_en) VALUES ('process', 'Test addition')"
        )
        conn.execute("DELETE FROM home_sections WHERE slug = 'trust'")
        conn.execute(
            "UPDATE home_sections SET sort_order = 100, is_published = 0, "
            "image_id = 'test-image' WHERE slug = 'hero'"
        )
        conn.execute(
            "INSERT INTO home_sections (slug, type, heading_en) "
            "VALUES ('test-extra', 'text_band', 'Test addition')"
        )
        conn.execute(
            "INSERT INTO home_items (section, title_en) VALUES ('test-extra', 'Test addition')"
        )
        conn.execute("UPDATE product_labels SET name_bg = NULL WHERE slug = 'floral'")
        conn.execute("UPDATE cookies_page SET title_en = 'Test edit' WHERE id = 'cookies'")
        conn.execute("DELETE FROM privacy_sections WHERE slug = 'rights'")
        conn.execute("DELETE FROM terms_sections WHERE slug = 'returns'")

    with psycopg.connect(worker_database_url) as conn:
        _restore_content_seed_rows(conn, _content_seed_rows)

    with psycopg.connect(worker_database_url, row_factory=dict_row) as conn:
        for table, seed_rows in _content_seed_rows.items():
            rows = conn.execute(
                sql.SQL("SELECT * FROM {}").format(sql.Identifier(table))
            ).fetchall()
            identity = next(column for column in ("id", "slug", "name") if column in seed_rows[0])
            assert sorted(rows, key=lambda row: row[identity]) == sorted(
                seed_rows, key=lambda row: row[identity]
            )
        for table, section in (("about_items", "process"), ("home_items", "trust")):
            row = conn.execute(
                sql.SQL("INSERT INTO {} (section, title_en) VALUES (%s, %s) RETURNING id").format(
                    sql.Identifier(table)
                ),
                (section, "Fresh test addition"),
            ).fetchone()
            assert row["id"] == max(seed["id"] for seed in _content_seed_rows[table]) + 1
