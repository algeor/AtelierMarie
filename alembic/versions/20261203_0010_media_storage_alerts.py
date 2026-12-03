"""Durable admin alerts for media saved locally after cloud storage failure."""

from alembic import op

revision = "20261203_0010"
down_revision = "20261203_0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE media_storage_alerts (
            operation_id TEXT PRIMARY KEY,
            media_kind TEXT NOT NULL CHECK (media_kind IN ('image', 'video')),
            owner_slug TEXT NOT NULL,
            media_id TEXT NOT NULL,
            failure_code TEXT NOT NULL,
            recipient TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL CHECK (status IN (
                'queued', 'sending', 'retry', 'sent', 'failed_permanent', 'unconfigured'
            )),
            attempts INTEGER NOT NULL DEFAULT 0,
            next_attempt_at TIMESTAMPTZ,
            lease_expires_at TIMESTAMPTZ,
            claim_token TEXT,
            last_error TEXT,
            sent_at TIMESTAMPTZ,
            created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        CREATE INDEX idx_media_storage_alerts_due
            ON media_storage_alerts (status, next_attempt_at, created_at);
    """)


def downgrade() -> None:
    op.execute("DROP TABLE media_storage_alerts")
