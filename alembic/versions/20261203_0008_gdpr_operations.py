"""Add minimal GDPR erasure progress and retry state."""

from alembic import op

revision = "20261203_0008"
down_revision = "20260820_0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE gdpr_erasure_operations (
            id TEXT PRIMARY KEY,
            request_fingerprint TEXT NOT NULL,
            scope_json JSONB NOT NULL,
            result_json JSONB NOT NULL,
            status TEXT NOT NULL CHECK (status IN (
                'local_committed', 'retry_required', 'review_required', 'complete'
            )),
            actor_user_id TEXT,
            actor_type TEXT NOT NULL CHECK (actor_type IN ('admin_user', 'api_key')),
            analytics_complete BOOLEAN NOT NULL DEFAULT false,
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX idx_gdpr_erasure_pending
            ON gdpr_erasure_operations (updated_at, id)
            WHERE analytics_complete = false;
        CREATE INDEX idx_gdpr_erasure_scope
            ON gdpr_erasure_operations USING GIN (scope_json);
    """)


def downgrade() -> None:
    op.execute("DROP TABLE gdpr_erasure_operations")
