# R2 storage migration — verification and remaining work

Last updated: 2026-12-03. Keep this file updated as findings, decisions, and verification results change.

## Current conclusion

**Verification complete. Not ready for live cutover. No application fixes implemented in this review.**

Three reproduced issues require resolution:

1. A database URL can commit before its rollback record is written.
2. The migration CLI exits successfully even when uploads fail.
3. Missing R2 configuration allows image uploads to write local files in production.

The combined targeted test run also has two fixture-isolation problems: six tests fail in combination but pass separately. These are not evidence of a production authentication defect.

## Remaining work — in order

This checklist covers the R2/backend work reviewed in this chat. It is not a complete project-wide backlog.

1. [ ] **Approve the backfill fix plan.** Confirm how rollback records remain recoverable across logging failures, DB commit failures, and interruptions. Detailed plan below.
2. [ ] **Fix rollback recording (R2-01).** Prevent committed URL changes from losing their recovery record; verify retry and rollback behavior.
3. [ ] **Fix CLI failure status (R2-02).** Return a nonzero exit code when uploads/processing fail; preserve the summary and agreed missing-file behavior.
4. [ ] **Fix test isolation (TEST-01 / TEST-02).** Restore About seed publication state and admin-key environment/cache state between tests.
5. [ ] **Decide and implement production fallback policy (R2-03).** Confirm when local image storage is allowed before retiring static serving.
6. [ ] **Pass required verification.** Run regression tests, the combined targeted selection, full backend lint/tests, and required frontend tests. Record actual results here.
7. [ ] **Complete deployment configuration.** Verify R2 bucket, credentials, public domain, and media URL settings; coordinate `remotePatterns` with the frontend workstream.
8. [ ] **Prepare and review the migration.** Preserve DB/media backups, verify rollback, and inspect a dry-run against the intended dataset. Resolve or explicitly account for missing files.
9. [ ] **Run the separately authorized backfill and validate media.** Cover product images/videos, site media, and derived About/Home images; verify public URLs, reruns, and residual legacy references.
10. [ ] **Complete cutover and eventual cleanup.** Remove static serving/proxy only when migration and fallback checks permit it. Retain the media volume through the agreed rollback window; obtain authorization before deleting it.

**Next action:** review and approve item 1. No implementation or live migration has been approved by this verification task.

## Scope and working agreements

- Authorized: compare the R2 change checklist against code, run isolated verification with fake storage, and record what remains.
- Implementation and architectural decisions require a plan and user confirmation.
- Frontend presentation/accessibility work belongs to the separate frontend chat.
- No real R2 migration, production data changes, static-media removal, or volume retirement was performed.
- Preserve concurrent documentation/Git cleanup and unrelated local changes.
- This file is the durable record for this review; temporary logs listed below may disappear. The findings and essential evidence are recorded here independently.

## Checkout and concurrent work

- Workspace: `/Users/I551270/Documents/GitHub/AtelierMarie`.
- Remote: `https://github.com/algeor/AtelierMarie.git`.
- Reviewed branch: `suggestions-for-you`.
- Reviewed HEAD: `8f06b8e7fdac29fa5a94f2d61026e1fdd24bcc51`.
- The working copy includes concurrent documentation and Git-tracking changes; the commit alone does not describe those changes.
- `.agents/`, `.claude/`, and `openspec/` are being removed from Git tracking but still exist locally. `.gitignore` now excludes these directories. Do not reverse or stage this cleanup.
- Root `REMAINING_WORK.md` was removed during that work; do not recreate it.
- Record R2 checklist corrections here rather than modifying the concurrently untracked OpenSpec files.
- This checkout was previously copied with its history/local work from `/Users/I551270/PycharmProjects/AtelierMarie`. The prior unrelated checkout was preserved at `/Users/I551270/Documents/GitHub/AtelierMarie.backup-20261203-170522-UTC`.

## Findings

### R2-01 — rollback record can be lost after a successful DB commit

Status: **Open; reproduced.**

Source: [backfill script](../../scripts/backfill_media_to_r2.py), approximately lines 353–363 at the reviewed revision.

The URL update commits when the `get_db()` context exits. `rewrite_log.record()` runs afterward. A logging error therefore leaves a committed URL without a reverse mapping.

Reproduction used one synthetic product image with three local variants and a rewrite-log path whose parent directory did not exist:

- First run raised `FileNotFoundError` after committing one URL.
- No rollback log was created.
- A retry with a valid log path skipped the already-R2 URL.
- Final state: three changed URLs, only two rollback records.

Impact: interruption/log-write failure can make the advertised rollback log incomplete. Merely retrying does not repair the missing record. Opening the log before work would catch some failures but would not by itself settle crash consistency between a file write and a DB commit.

### R2-02 — upload errors still produce CLI exit code zero

Status: **Open; reproduced.**

Source: [backfill CLI](../../scripts/backfill_media_to_r2.py), approximately lines 547–548.

The CLI prints the summary and returns `0` unconditionally. Injecting failures for all three image-variant uploads produced `errors: 3` while the actual `main()` returned `0`.

Impact: an operator or automation checking the exit status can mistake an incomplete migration for success. Preserve the existing distinction between missing files (documented as nonfatal) and upload/processing errors unless the user approves a policy change.

### R2-03 — production image uploads can fall back to local disk

Status: **Open; reproduced; policy decision required.**

Source: [image service](../../app/services/image_service.py), approximately lines 237–254.

`StorageConfigError` triggers local writes without checking the environment. With validated `production` settings and R2 unset, processing a synthetic JPEG returned three `/static/products/...` URLs and created all three WebP variants on disk.

Impact: removing the static mount/volume while this behavior remains can produce uploads that cannot be served. The code comment describes development fallback, but the implementation also permits production fallback.

Decision to confirm before implementation: allow local fallback only in an explicitly supported development mode, or retain an intentional production local-storage mode and postpone static retirement. No policy has been selected by this review.

### TEST-01 — seeded About publication state leaks between tests

Status: **Open; deterministic reproduction.**

Sources: [root fixtures](../../conftest.py), approximately lines 91–113; [About service tests](../../tests/test_about_service.py); [real-app About tests](../../tests/realapp/test_about_routes.py).

`about_sections` and `about_items` are excluded from per-test cleanup as seed tables. A service test changes publication state, and the real-app test later sees `differentiators` instead of the expected `philosophy` section. A fix must restore seed state without erasing required defaults.

### TEST-02 — real-app admin key contaminates later root-fixture tests

Status: **Open; deterministic reproduction.**

Sources: [real-app fixtures](../../tests/realapp/conftest.py), approximately line 59; [root admin client](../../conftest.py), approximately line 634.

The real-app fixture sets `ADMIN_API_KEY=test-admin-key` without restoring the prior environment. Root clients send the different fixture key `test-admin-key-fixture`. Later admin video requests return 401 instead of the expected success/conflict status. These are synthetic test keys.

## Verification evidence

### Isolation

- Used the project's Python 3.11 `.venv`.
- Disabled copied `.env` loading and cleared application-setting environment overrides.
- Used a separate PostgreSQL 16 container and temporary media directories; existing app/PostgreSQL containers were not test targets.
- Injected fake object storage. The pytest runner restricted Python socket connections to loopback.
- Ran pytest serially with `-n 0 -o addopts= -q --tb=short` to expose fixture-order interactions.
- Failure probes used synthetic files and another temporary database cloned from the test template. That probe database was dropped in `finally`.

### Results

| Check | Result | Interpretation |
| --- | --- | --- |
| Targeted combined pytest run | 144 passed, 6 failed, 1 warning; 150 total | Not green |
| Separate rerun of the six failing tests | 6 passed | Supports order-dependent fixture diagnosis |
| Minimal ordered reproduction | 1 passed, 2 failed | Both fixture problems reproduced |
| Three failure probes | All three reproduced | Cutover issues confirmed |
| Targeted Ruff checks | Passed | Not a full repository lint run |
| OpenSpec strict validation | Passed | Artifact/schema validation, not implementation completion |

The warning was Pillow's `DecompressionBombWarning` in the deliberate oversized-image rejection test.

Targeted run selection, in order:

```text
tests/test_object_storage_service.py
tests/test_backfill_media_to_r2.py
tests/test_image.py
tests/test_product_image_service.py
tests/test_video_service.py
tests/test_product_video_service.py
tests/test_about_service.py
tests/test_home_service.py
tests/test_site_media_service.py
tests/realapp/test_about_routes.py
tests/realapp/test_site_media_routes.py
tests/test_admin_routes.py::TestAdminProductVideoRoutes
tests/test_order_service.py::TestCheckoutSuccess::test_checkout_succeeds_when_object_storage_is_down
```

Notable passing groups: object storage (20), backfill (8), image processing (48), product images (10), video service (11), product videos (20). Checkout while object storage is unavailable also passed.

Failing tests in the combined run:

```text
tests/realapp/test_about_routes.py::TestPublicAbout::test_get_about_shape_and_order
tests/test_admin_routes.py::TestAdminProductVideoRoutes::test_upload_returns_202_processing_status
tests/test_admin_routes.py::TestAdminProductVideoRoutes::test_upload_processing_conflict_maps_to_409
tests/test_admin_routes.py::TestAdminProductVideoRoutes::test_get_video_status
tests/test_admin_routes.py::TestAdminProductVideoRoutes::test_delete_video_returns_204
tests/test_admin_routes.py::TestAdminProductVideoRoutes::test_patch_video_sort_order
```

Minimal reproduction order (first passes; subsequent two fail):

```text
tests/test_about_service.py::test_public_read_filters_unpublished_sections_and_items
tests/realapp/test_about_routes.py::TestPublicAbout::test_get_about_shape_and_order
tests/test_admin_routes.py::TestAdminProductVideoRoutes::test_get_video_status
```

Preserved failure-probe output:

```json
{
  "rollback_log_failure": {
    "exception": "FileNotFoundError",
    "db_urls_already_committed": 1,
    "failed_log_exists": false,
    "retry_skipped_already_r2": 1,
    "rollback_records_after_retry": 2,
    "total_changed_urls": 3
  },
  "cli_upload_failure": {
    "exit_code": 0,
    "reported_errors": 3
  },
  "unconfigured_production_image_upload": {
    "environment": "production",
    "returns_local_urls": true,
    "local_variants_created": 3
  }
}
```

Temporary supporting artifacts (historical paths; do not assume they survive):

- `/tmp/run_atelier_r2_verification.py` — isolated pytest runner and selection.
- `/tmp/probe_atelier_r2_failures.py` — three issue reproductions.
- `/tmp/atelier-r2-verification-pytest.log` and `/tmp/atelier-r2-verification-results.xml`.
- `/tmp/atelier-r2-isolated-rerun-pytest.log` and `/tmp/atelier-r2-isolated-rerun-results.xml`.
- `/tmp/atelier-r2-order-repro-pytest.log` and `/tmp/atelier-r2-order-repro-results.xml`.
- `/tmp/atelier-r2-failure-probes.log` and `/tmp/atelier-r2-failure-probe-results.json`.

## OpenSpec checklist reconciliation

Change: `migrate-image-storage-to-r2`. Original checklist: **27/36 checked**. Do not treat that number as verified completion. `openspec status` reporting `isComplete: true` describes artifact availability.

| Task | Recorded state | Review disposition |
| --- | --- | --- |
| 1.1 boto3 dependency/lock | Unchecked | Already implemented: `pyproject.toml` includes boto3; `uv.lock` pins 1.43.72; installed import verified |
| 1.4 public media URL / remotePatterns | Unchecked | Remains open; `remotePatterns` absent, deploy domain not verified. Absence alone is not a demonstrated rendering failure with optimization disabled |
| 3.1 remove local image writes | Checked | Incomplete as written: R2-03 proves local fallback remains |
| 6.1 static mount/startup retirement | Unchecked | Remains open; gated on successful migration and fallback policy |
| 6.2 Nginx proxy / volume retirement | Unchecked | Remains open; preserve existing media until cutover/rollback verification |
| 7.3 summary / rollback log | Checked | Partially implemented; R2-01 and R2-02 require follow-up |
| 9.1 full lint/backend/frontend checks | Unchecked | Remains open; targeted combined tests fail and full required suites were not run |
| 9.2 bucket/credentials/domain | Unchecked | Remains open; real infrastructure not verified |
| 9.3 live dry-run/backfill | Unchecked | Remains open; no production migration attempted |
| 9.4 public URL verification/cutover | Unchecked | Remains open |
| 9.5 residual URL check/volume retirement | Unchecked | Remains open |

The backfill already covers product images/videos, site-media assets, and image-ID-derived About/Home media. Do not reduce follow-up coverage to product images alone.

Remaining legacy infrastructure observed:

- `app/main.py` creates static directories and mounts `/static`.
- `compose.yml` mounts `atelier_static` and defaults `NEXT_PUBLIC_MEDIA_URL` to local static media.
- `technical_documentation/deploy/docker-deployment.md` still documents the Nginx `/static/` proxy.

## Proposed next implementation — not yet approved

**First bounded step: fix backfill rollback recording and exit status.**

1. Agree the recovery guarantee before changing the log/transaction protocol: every committed URL rewrite must have a durable recovery record, and a failed DB commit must not cause an incorrect rollback. A file append and database commit are separate operations; moving a line alone is not a complete guarantee.
2. Validate/open the log destination before uploads or DB mutations. Define interruption handling, retry behavior, and how rollback distinguishes committed rewrites from attempted rewrites. Present any journal-format/schema change for approval before implementation.
3. Return a nonzero CLI status when `summary.errors` is nonzero; retain the human-readable summary. Keep documented missing-file behavior unless separately changed.
4. Add regression coverage for invalid/unwritable log paths, logging failure during a run, DB commit failure after recording an attempted rewrite, retry/recovery, and CLI upload-error exit status. Retain dry-run/idempotency/external-URL coverage.
5. Run focused backfill checks on a fresh disposable database with fake storage; update this file with the actual result and remaining limits.

Subsequent bounded steps, each with its own agreed plan:

- Fix About seed restoration and admin-key environment/cache isolation; rerun the minimal reproduction and combined targeted selection.
- Confirm and implement the production fallback policy; verify both configured-R2 behavior and allowed local-development behavior.
- Run the full required checks and coordinate any media-domain frontend configuration with the frontend workstream.

## Live cutover sequence — pending, not authorized by this review

1. Resolve the findings, pass required checks, and verify the recovery procedure.
2. Verify the intended bucket, credentials, public domain, and deployed configuration without exposing secrets.
3. Preserve DB/media backups and run a dry-run against the intended dataset; review missing files, errors, external URLs, and all media owners.
4. Perform the separately authorized migration with a durable rollback record; verify rerun behavior and all residual legacy references. Derived About/Home images require object/read-path checks as well as DB URL checks.
5. Verify representative public images/videos, admin uploads/deletes, About/Home/site media, and storefront rendering.
6. Retire the static mount/proxy only after the fallback decision and migration checks allow it. Keep the volume through the agreed rollback window; confirm data-removal authorization before deleting it.

## Test infrastructure cleanup

- Temporary container: `atelier-r2-verify-20261203-191704`.
- ID: `accadd4a2adb03755ee080176411c5f400d1c3d3c4d14bbd8e1cd9e70dd35501`.
- Label: `codex.task=atelier-r2-verification`. PostgreSQL 16 Alpine; loopback port 63596; `--rm`; memory-backed data directory; no existing volumes.
- Cleanup status: **complete**. Verified the exact ID, name, label, auto-remove setting, and temporary storage before stopping this container only. Confirmed its ID no longer appears in Docker's container list. The temporary databases are gone. Recreate isolated infrastructure before rerunning the historical runner; its saved connection state is now stale.
- Starting Docker Desktop also started the existing `ateliermarie-frontend-1`, `ateliermarie-backend-1`, and `ateliermarie-postgres-1` according to their restart policies. They were not test targets and must be left alone.

## Resume checklist

- [x] Compare the change checklist and implementation.
- [x] Run isolated targeted verification and diagnose failures.
- [x] Reproduce the three migration issues.
- [x] Persist findings, evidence, checklist corrections, and proposed next work.
- [x] Confirm temporary test container removal.
- [x] Confirm no application/test source changes were introduced by this review.
- [ ] Obtain approval for the first bounded implementation plan.
- [ ] Implement and verify the approved fixes; append results here.
- [ ] Complete remaining checks and separately authorized cutover work.
