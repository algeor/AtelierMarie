"""Add the editable bilingual Souvenirs product type."""

from alembic import op

revision = "20261203_0011"
down_revision = "20261203_0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO product_types (slug, name_en, name_bg, sort_order, is_active)
        SELECT 'souvenirs', 'Souvenirs', 'Сувенири', COALESCE(MAX(sort_order), -1) + 1, 1
        FROM product_types
        ON CONFLICT (slug) DO NOTHING
        """
    )


def downgrade() -> None:
    # Keep the term: it may predate this migration or now have products/admin edits.
    pass
