"""Explicit maintenance/backfill; never called by application startup or writes."""

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import get_settings
from app.database import close_db, init_db
from app.services.product_embedding_service import refresh_embeddings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--database-url", required=True, help="Explicit target; never defaults to production"
    )
    parser.add_argument("--product-id", action="append", dest="product_ids")
    parser.add_argument("--batch-size", type=int, default=32)
    parser.add_argument("--model")
    parser.add_argument("--revision")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()
    if not 1 <= args.batch_size <= 128:
        parser.error("--batch-size must be between 1 and 128")
    settings = get_settings()
    model, revision = (
        args.model or settings.product_embedding_model,
        args.revision or settings.product_embedding_revision,
    )
    if bool(args.model) != bool(args.revision):
        parser.error("An override must specify both --model and --revision")
    provider = None
    init_db(args.database_url)
    try:
        if not args.dry_run:
            from app.services.product_embedding_provider import LocalEmbeddingProvider

            provider = LocalEmbeddingProvider(model, revision)
        stats = refresh_embeddings(
            provider,
            model=model,
            revision=revision,
            product_ids=args.product_ids,
            batch_size=args.batch_size,
            dry_run=args.dry_run,
            force=args.force,
        )
        print(json.dumps(stats, sort_keys=True))
        return int(stats["failed"] > 0 or stats["changed_during_refresh"] > 0)
    finally:
        close_db()


if __name__ == "__main__":
    raise SystemExit(main())
