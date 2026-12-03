"""Portable product embeddings; pgvector is an optional comparison backend."""

from alembic import op

revision = "20261203_0009"
down_revision = "20261203_0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE product_embeddings (
            product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            model TEXT NOT NULL,
            model_revision TEXT NOT NULL,
            preprocessing_version TEXT NOT NULL,
            dimensions INTEGER NOT NULL CHECK (dimensions > 0),
            embedding JSONB NOT NULL CHECK (jsonb_typeof(embedding) = 'array'),
            source_text_hash TEXT NOT NULL CHECK (length(source_text_hash) = 64),
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            refreshed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (product_id, model, model_revision, preprocessing_version),
            CHECK (jsonb_array_length(embedding) = dimensions)
        );
        CREATE INDEX idx_product_embeddings_model
            ON product_embeddings(model, model_revision, preprocessing_version);
    """)


def downgrade() -> None:
    op.execute("DROP TABLE product_embeddings")
