# R2 storage migration — verification and remaining work

Last updated: 2026-12-03. Keep this file updated as findings, decisions, and verification results change.

## Current conclusion

**Approved backfill/test-isolation fixes and image/video local fallback with alerts are implemented and verified. Live deployment/cutover preparation remains.**

Original migration findings and current status:

1. **Fixed:** a database URL could commit before its rollback record was written.
2. **Fixed:** the migration CLI exited successfully even when uploads failed.
3. **Resolved under the approved policy:** images and videos save locally after R2 failure, show a dismissible admin notice, and queue an independent failure email. Static serving and persistent local media storage remain required.

**Current fallback verification: 156 distinct backend cases and 11 frontend cases passed; frontend types and scoped Python/frontend lint passed.** The final focused rerun passed 22 backend cases, including the initial editor-load video warning. Full suites were not rerun for this feature; no live R2 or email operations were performed.

**Historical test-isolation verification:** all 1,741 distinct backend tests have passing results across runs. The full directory run passed 1,736 tests with no assertion failures, then the disposable PostgreSQL data directory filled and blocked five remaining tests (six setup/teardown errors). The complete final webhook module passed all 16 tests on a fresh disposable database. These results precede the fallback feature and subsequent parallel changes.

The original combined run had two fixture-isolation problems: six tests failed together but passed separately. The fixed expanded combined run is green. These were fixture defects, not evidence of a production authentication defect.

## Remaining work — in order

This checklist covers the R2/backend work reviewed in this chat. It is not a complete project-wide backlog.

1. [x] **Approve the backfill fix plan.** User approved the durable-log/conditional-recovery approach in this chat.
2. [x] **Fix rollback recording (R2-01).** Durable log sync precedes DB commit; failure/retry and conditional recovery cases passed.
3. [x] **Fix CLI failure status (R2-02).** Errors return nonzero; successful runs and documented missing-file behavior are covered.
4. [x] **Fix test isolation (TEST-01 / TEST-02).** Restored editable content/taxonomy seed state, shared/scoped admin settings, and corrected real-session test clients. Verified all backend test cases across runs.
5. [x] **Implement the requested local fallback with alerts (R2-03).** Approved and implemented for images and videos: complete local saving on R2 failure, a dismissible admin notice, and independent queued failure email. Verified 156 backend cases, 11 frontend cases, frontend types, and scoped lint; see [the implementation and operational requirements](r2-local-fallback-alert-plan.md).
6. [ ] **Complete release-wide verification.** Bounded fallback regression tests, frontend types, and scoped lint are complete. Full repository/backend/frontend checks remain a release-preparation item; record results against the intended release revision.
7. [ ] **Complete deployment configuration.** Verify R2 bucket, credentials, public domain, and media URL settings; coordinate `remotePatterns` with the frontend workstream.
8. [ ] **Prepare and review the migration.** Preserve DB/media backups, verify rollback, and inspect a dry-run against the intended dataset. Resolve or explicitly account for missing files.
9. [ ] **Run the separately authorized backfill and validate media.** Cover product images/videos, site media, and derived About/Home images; verify public URLs, reruns, and residual legacy references.
10. [ ] **Revise cutover/cleanup for local fallback.** The user now requires local saving when R2 fails. Keep static serving/proxy and persistent media storage while fallback is supported; retirement requires a separately approved replacement or policy change.

**Next deployment action:** complete release verification, then apply the new alert migration and verify the configured admin email/provider and local media origin as part of separately authorized deployment preparation (items 6–7). Live R2 backfill remains separate work.

## Test isolation implementation — complete

The user explicitly requested "fix test isolation" and then "go on". Scope is the reproduced seed-state/admin-key leaks and the same seed-state leak in Home content; preserve the existing template-clone-per-worker architecture.

Implementation plan and changes:

1. Capture the pristine About/Home content from the newly cloned worker database before the first test edits it. Restore the four content tables before each test, respecting parent/child dependencies and resetting item sequences to the seed IDs. This restores publication, locale text, images, order, deleted rows, and added rows without hardcoding migration seed content.
2. Share the root admin test key with real-app fixtures. Remove direct environment/cache mutations from real-app admin clients, including the order-client variant.
3. Add a per-test settings guard that restores `ADMIN_API_KEY` and `DATABASE_URL` to their values after session/module setup and clears cached Settings. Intentional module and per-test configuration overrides remain supported.
4. Add regression coverage for restoring edits/deletions/additions/sequences and for configuring fake storage before admin-client setup. Rerun the original failure sequence, expanded combined storage/media tests, and the backend suite.

Files owned by this fix: `conftest.py`, `tests/realapp/conftest.py`, the admin-order-client fixture in `tests/realapp/test_order_routes.py`, `tests/test_fixture_isolation.py`, `tests/realapp/test_fixture_isolation.py`, and this review. Preserve the earlier approved backfill changes and concurrent `codex/` work.

Initial ordered verification: **7 passed in 3.31s**, including the original three-test reproduction, a corresponding Home service/route pair, and both new regression tests.

Expanded combined verification: **181 passed, 1 warning in 26.30s, exit code 0**. The warning is the expected Pillow oversized-image rejection warning. Included the original media/storage selection plus real-app Home routes and the first two fixture regressions. Backend runs were serial, with copied `.env` loading disabled and external Python network calls blocked.

First full backend run: **1727 passed, 13 failed, 9 warnings in 236.66s**. It exposed additional test-state/configuration defects that the narrow media selection did not cover:

- Eight real-session/cart/reaction/comment/OAuth tests used HTTP clients with secure cookies enabled, so automatic session-cookie persistence did not work. Use HTTPS for shared real-app clients, the standalone OAuth client, and the standalone real-middleware cart test. Read the current session from the client cookie jar and clear cookies before explicitly switching identities. The middleware deliberately reissues the same cookie on every ordinary response; the continuity regression checks that behavior.
- Cookie/Privacy/Terms service seed checks saw content edited by earlier admin-route tests. Extend the pristine seed snapshot reset to legal content.
- A taxonomy seed invariant saw a locale field nulled by an earlier test. Restore editable taxonomy seeds too. Include FAQ in the same editor-content reset; its existing per-module restore alone cannot undo mutations from preceding modules. The explicit reset allowlist now covers 16 content/taxonomy tables; other seed-table policies remain unchanged.
- One inventory cancellation test assumed random UUID order among reversal rows with identical transaction timestamps. Replace that order assertion with a check that each reversal references its original sale issue and negates its quantity, retaining the expected number of movements. This changes only the test.

Additional file scope: `tests/realapp/test_integration.py`, the real-session client in `tests/test_auth_integration.py`, the standalone real-middleware client in `tests/test_cart_routes.py`, the order client in `tests/realapp/test_delivery_checkout.py`, and the cancellation assertion in `tests/test_order_inventory_integration.py`. Added a secure-cookie continuity regression and restored the exact missing-file count assertion in the earlier backfill regression now that leaked content image IDs are reset. No application code or schema changes.

Follow-up module run: **135 passed, 1 failed**. All original full-suite failures in the selected modules passed; the new secure-cookie regression received the root fake client after a non-contiguous selection of nested/root/nested test files. A separate temporary pytest project with one root fixture and one nested override reproduced the same scope failure: **2 passed, 1 failed**. This is an installed **pytest 9.1.1** collection/fixture-visibility issue, independent of the application. Use directory selection or group nested files together; no pytest dependency upgrade or fixture architecture workaround was introduced.

Final focused regressions with grouped file selection: **34 passed in 8.74s**, covering both real-app fixture regressions, seed restoration, and all backfill tests.

During verification another chat began changing application files and adding a GDPR migration. To validate this chat's changes without incorporating that concurrent work, created an isolated worktree at `/tmp/atelier-isolation-final-20261203-175341`, based on `41a912fa6654ff29422d2ede19476eeeb96fd3f8`, and copied only this chat's 12 Python source/test files plus this review. Shared only the Python dependency environment; application/test imports came from the isolated worktree. Final backend verification ran there against disposable PostgreSQL, with `.env` loading disabled.

Final results:

- Full directory command: `.venv/bin/python /tmp/run_atelier_isolation_final.py tests`. **1,736 passed, 9 warnings, 6 infrastructure errors in 294.00s**. No assertion failures. The errors affected five distinct tests at the end of `tests/test_webhooks.py`; the last test also had a teardown error. PostgreSQL reported `DiskFull` while writing WAL, then entered recovery. The bounded memory-backed test data directory had reached its size limit after repeated verification runs.
- Fresh-database rerun: `.venv/bin/python /tmp/run_atelier_isolation_final.py tests/test_webhooks.py`. **16 passed in 3.89s, exit code 0.** Used a fresh 2 GiB memory-backed data directory with bounded WAL/checkpoint settings.
- Compared unique `(classname, name)` cases in the JUnit results: all **1,741** cases from the full run have passing results in the full run or final-module rerun. This is coverage across runs, not a claim of one uninterrupted green full run.
- Scoped Ruff lint/format and whitespace checks passed. Frontend checks were not rerun for fixture-only changes.
- Confirmed all 12 Python source/test files in the working checkout matched the isolated snapshot before cleanup. Concurrent application/GDPR, analytics, and `.gitignore` work was not copied into verification and must not be staged with this change.

User instruction after verification: **commit and push** the completed fixes. Stage only the owned files; preserve the concurrent application/GDPR and `codex/` work.

Commit-hook follow-up: repository hooks use Ruff 0.11.13, while the local environment uses a newer Ruff. Used an equivalent Alembic Config import alias that satisfies both import sorters. Marked eight existing short dummy Stripe values in order-route tests with the hook's explicit test-secret allowlist comments; values and test behavior are unchanged. The secret-scan hook refreshed the admin test key's line number in `.secrets.baseline`, so that metadata file is also part of the publication scope (14 files total). These post-test changes affect imports/comments/scan metadata, not application behavior or the tested isolation/recovery logic.

Disposable verification container: `atelier-isolation-20261203-173839`, ID `6c0530059281f0949a093cc1fc047e5e6cff6c0f2a65a7e697fac2df77f2d2b3`, label `codex.task=atelier-test-isolation`, loopback port 65256. PostgreSQL 16 Alpine, auto-remove, memory-backed storage, no existing volumes. It auto-removed after the final infrastructure failure; confirmed its exact ID was absent.

Cleanup **complete**: the fresh final-module container `atelier-isolation-tail-20261203-175954` (loopback port 54357) was checked by exact ID/name/label and temporary storage configuration before stopping it; confirmed auto-removal. Removed only the task-created isolated worktree after verifying the source files still matched. The original app containers and shared Python environment remain untouched.

Temporary evidence: `/tmp/run_atelier_isolation_verification.py`, `/tmp/atelier-isolation-order-pytest.log`, `/tmp/atelier-isolation-order-results.xml`, `/tmp/atelier-isolation-combined-pytest.log`, `/tmp/atelier-isolation-combined-results.xml`, `/tmp/atelier-isolation-backend-pytest.log`, `/tmp/atelier-isolation-backend-results.xml`, `/tmp/atelier-isolation-followup-pytest.log`, `/tmp/atelier-isolation-followup-results.xml`, `/tmp/atelier-isolation-final-regression-pytest.log`, `/tmp/atelier-isolation-final-regression-results.xml`, `/tmp/run_atelier_isolation_final.py`, `/tmp/atelier-isolation-backend-final-pytest.log`, `/tmp/atelier-isolation-backend-final-results.xml`, `/tmp/atelier-isolation-backend-tail-pytest.log`, `/tmp/atelier-isolation-backend-tail-results.xml`, `/tmp/atelier-isolation-final-state.json`. Connection/worktree paths are now stale after cleanup.

## Scope and working agreements

- Authorized: initial isolated R2 verification, the approved backfill recovery/exit-status fixes, the subsequently requested test-isolation fixes, and commit/push after verification.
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

Status: **Fixed and regression-tested after user approval.** The description below preserves the original failure evidence at the initial reviewed revision.

Source: [backfill script](../../scripts/backfill_media_to_r2.py), approximately lines 353–363 at the reviewed revision.

The URL update commits when the `get_db()` context exits. `rewrite_log.record()` runs afterward. A logging error therefore leaves a committed URL without a reverse mapping.

Reproduction used one synthetic product image with three local variants and a rewrite-log path whose parent directory did not exist:

- First run raised `FileNotFoundError` after committing one URL.
- No rollback log was created.
- A retry with a valid log path skipped the already-R2 URL.
- Final state: three changed URLs, only two rollback records.

Impact: interruption/log-write failure can make the advertised rollback log incomplete. Merely retrying does not repair the missing record. Opening the log before work would catch some failures but would not by itself settle crash consistency between a file write and a DB commit.

### R2-02 — upload errors still produce CLI exit code zero

Status: **Fixed and regression-tested after user approval.** The description below preserves the original failure evidence at the initial reviewed revision.

Source: [backfill CLI](../../scripts/backfill_media_to_r2.py), approximately lines 547–548.

The CLI prints the summary and returns `0` unconditionally. Injecting failures for all three image-variant uploads produced `errors: 3` while the actual `main()` returned `0`.

Impact: an operator or automation checking the exit status can mistake an incomplete migration for success. Preserve the existing distinction between missing files (documented as nonfatal) and upload/processing errors unless the user approves a policy change.

### R2-03 — production image uploads can fall back to local disk

Status: **Implemented and verified after explicit user approval.** Images/videos now save locally after R2 failure, expose an admin-only dismissible notice, and queue an independent failure email. Both-storage failure is reported accurately; email failure does not roll back successful media saving. The description below preserves the original failure evidence.

Source: [image service](../../app/services/image_service.py), approximately lines 237–254.

`StorageConfigError` triggers local writes without checking the environment. With validated `production` settings and R2 unset, processing a synthetic JPEG returned three `/static/products/...` URLs and created all three WebP variants on disk.

Impact: removing the static mount/volume while this behavior remains can produce uploads that cannot be served. The code comment describes development fallback, but the implementation also permits production fallback.

User decision after backend verification: preserve local saving on R2 failure, show a dismissible message, and email the admin. Both-image/video scope and the persistent alert queue/response contract were approved and implemented. Static retirement remains incompatible with active local fallback. See [the implementation record](r2-local-fallback-alert-plan.md).

### TEST-01 — seeded About publication state leaks between tests

Status: **Fixed and verified.** The description below preserves the original failure evidence. The same reset now covers Home, legal/FAQ content, and taxonomy seeds.

Sources: [root fixtures](../../conftest.py), approximately lines 91–113; [About service tests](../../tests/test_about_service.py); [real-app About tests](../../tests/realapp/test_about_routes.py).

`about_sections` and `about_items` are excluded from per-test cleanup as seed tables. A service test changes publication state, and the real-app test later sees `differentiators` instead of the expected `philosophy` section. A fix must restore seed state without erasing required defaults.

### TEST-02 — real-app admin key contaminates later root-fixture tests

Status: **Fixed and verified.** Real-app clients share the root key, preserve configured fake media storage, and no longer mutate auth settings; the per-test guard restores fixture-owned env/cache state. The description below preserves the original failure evidence.

Sources: [real-app fixtures](../../tests/realapp/conftest.py), approximately line 59; [root admin client](../../conftest.py), approximately line 634.

The real-app fixture sets `ADMIN_API_KEY=test-admin-key` without restoring the prior environment. Root clients send the different fixture key `test-admin-key-fixture`. Later admin video requests return 401 instead of the expected success/conflict status. These are synthetic test keys.

## Initial verification evidence — before the backfill fixes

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
| 7.3 summary / rollback log | Checked | R2-01 and R2-02 now fixed and regression-tested; live recovery/cutover verification remains separate |
| 9.1 full lint/backend/frontend checks | Unchecked | Backend cases now pass across runs and scoped lint passes; full repo/frontend checks and an uninterrupted full green run remain unverified |
| 9.2 bucket/credentials/domain | Unchecked | Remains open; real infrastructure not verified |
| 9.3 live dry-run/backfill | Unchecked | Remains open; no production migration attempted |
| 9.4 public URL verification/cutover | Unchecked | Remains open |
| 9.5 residual URL check/volume retirement | Unchecked | Remains open |

The backfill already covers product images/videos, site-media assets, and image-ID-derived About/Home media. Do not reduce follow-up coverage to product images alone.

Remaining legacy infrastructure observed:

- `app/main.py` creates static directories and mounts `/static`.
- `compose.yml` mounts `atelier_static` and defaults `NEXT_PUBLIC_MEDIA_URL` to local static media.
- `technical_documentation/deploy/docker-deployment.md` still documents the Nginx `/static/` proxy.

## Approved backfill implementation plan

**Completed bounded step: fix backfill rollback recording and exit status.**

### Concrete plan, approved and implemented 2026-12-03

**Approved by the user in this chat:** retain the existing JSONL recovery log and make it durable before committing each database URL change. Implemented as described below.

Relationship to R2: this is the script that uploads existing local media and changes their stored links from `/static/products/...` to the configured R2 public domain. It does not provision the bucket or perform the eventual deployment cutover.

Proposed file scope:

- `scripts/backfill_media_to_r2.py` — log lifecycle/durability, transaction ordering, conditional URL update, CLI exit status.
- `tests/test_backfill_media_to_r2.py` — meaningful failure/retry regression coverage.
- This review and the script's usage documentation — explain recovery-log semantics and the rollback procedure.

Implementation sequence:

1. **Preflight the log on a live run.** Open the requested append destination before any uploads or DB changes; fail clearly if it cannot be used. Validate existing records and reject an incomplete/malformed final record without silently discarding evidence. A dry-run must still create no log and change no data.
2. **Upload each file first.** Preserve the existing upload-before-URL-change order and deterministic R2 object keys.
3. **Update the URL inside a transaction, conditional on its old value.** If the row/URL changed since it was selected, report a conflict rather than overwrite a newer value.
4. **Append and durably sync the old/new mapping before the transaction commits.** Keep the existing record fields. Flush and `fsync` the file; make a newly created log's directory entry durable on the supported filesystem as well. Keep the append/sync inside `get_db()` so a logging error rolls back the uncommitted URL update and stops the run.
5. **Commit only after recording succeeds.** The guarantee is that every committed rewrite has a durable mapping. The log can contain an attempted rewrite whose transaction never committed; it must not be interpreted as a list of guaranteed successful changes.
6. **Define conditional recovery.** For each recorded table/row/column, restore the old URL only if the current value equals the recorded new URL. If it already equals the old URL, leave it alone; if it equals something else or the row is missing, report it for review. Process repeated records in reverse order. This handles failure after logging but before commit without overwriting unrelated later edits. No automatic rollback command currently exists; this step documents the reviewed procedure rather than silently adding one.
7. **Return failure status for real errors.** Return nonzero when `summary.errors` is nonzero. Logging/DB failures must also terminate unsuccessfully with a clear message. Keep the summary and the documented nonfatal missing-file behavior.
8. **Verify on disposable data with fake R2.** Test invalid log destinations before work, mid-run append/sync failure, DB commit failure after logging, retry using the retained log, conflicting DB changes, upload-error CLI status, and the conditional recovery cases. Retain existing dry-run, idempotency, external-URL, missing-file, and derived About/Home-media coverage.

Expected failure behavior:

| Failure point | Database URL | Recovery evidence / next action |
| --- | --- | --- |
| Before or during upload | Old URL | Report failure; retry upload |
| Log append/sync fails | Current URL update rolls back | Stop; repair log destination or incomplete tail before retry |
| After durable log write, before DB commit | Old URL if rolled back; may be new after a completed commit | Compare current URL with recorded values before recovery |
| After successful commit | New R2 URL | Durable old/new mapping exists; retry skips the migrated URL |

Operational limit: this proposal assumes one migration process and a retained recovery log on reliable persistent storage. Loss of that storage requires the preserved backups. Derived About/Home images do not rewrite URL columns; their migration and rollback still require checking the configured read path and keeping local media.

Approval received and implementation verified for this bounded file scope. Production fallback policy and live migration remain separate decisions.

### Implementation results

- Implementation base HEAD: `3012bad` (`Clean up tracked workspace files and document R2 verification`). Application sources were unchanged by that concurrent cleanup.
- Changed only `scripts/backfill_media_to_r2.py`, `tests/test_backfill_media_to_r2.py`, and this review for the approved work. Concurrent `codex/` work was left alone. No commit or staging was performed by this implementation.
- Log preflight opens and validates existing evidence before uploads, syncs the file and containing directory, and preserves malformed logs for operator review. Dry-runs do not open or modify the log.
- Each URL update is conditional on the previously read URL. Conflicts are counted as errors instead of overwriting a later edit.
- Each mapping is flushed and synced inside the DB transaction before commit. Logging failures abort and roll back the current URL change. A durable attempted record can survive a failed commit; recovery checks the current DB value.
- CLI errors return `1`; fatal log/DB errors produce a clear stderr message. Successful runs return `0`; missing source files remain reported and nonfatal.
- Documented conditional recovery in the script usage text. No automatic rollback command was introduced.

Verification command (isolated runner, fake storage, disposable PostgreSQL):

```text
.venv/bin/python /tmp/run_atelier_r2_fix_verification.py tests/test_object_storage_service.py tests/test_backfill_media_to_r2.py
```

Result: **51 passed in 7.53s, exit code 0.**

- Backfill: all original 8 tests plus 23 new cases passed.
- Object storage: all 20 existing tests passed.
- New cases cover unusable destinations, permission denial, malformed/incomplete/invalid-UTF-8 logs, preflight sync failure, mid-run sync failure, partial append, commit failure, retained-log retries, durable-sync-before-commit ordering, concurrent edits/deletions, conditional recovery, and CLI status/error reporting.
- The first regression run was 30 passed / 1 failed because a new CLI test assumed the thumbnail was the only missing file. Existing About/Home seed image IDs persist between tests. Corrected the assertion to check the specific missing thumbnail's report and unchanged URL without assuming a global missing-file count; global fixture isolation remains open.
- Targeted Ruff lint and formatting checks passed. Full repository lint/backend/frontend suites were not rerun for this bounded script change.

Temporary evidence paths:

- `/tmp/run_atelier_r2_fix_verification.py`.
- `/tmp/atelier-r2-fix-pytest.log`.
- `/tmp/atelier-r2-fix-results.xml`.

#### Conditional recovery procedure

Stop migration writers and review the retained log against the intended database and backups. Process records in reverse order. Table/column identifiers must come from the script's fixed target allowlist; bind all row IDs and URL values as SQL parameters. For example, a product image's main URL uses:

```sql
UPDATE product_images SET image_url = %s
WHERE id = %s AND image_url = %s;
```

Bind `(record.old_url, record.row_id, record.new_url)`. The predicate prevents overwriting a different current value. If no row was updated, inspect it: already-old means no action; missing/different means operator review. Product videos use `id`; site-media assets use `key`, as defined in `_URL_TARGETS`. Keep a reviewed record of recovery outcomes. This documents the procedure; it is not permission to execute it on live data.

#### Disposable infrastructure for implementation verification

- Container: `atelier-r2-fix-20261203-172839`.
- ID: `e9aca69cf8da118079d1a3bfa7968eb3f1028e4b7c14bc6f9f61f2d786bdb7e3`.
- Label: `codex.task=atelier-r2-backfill-fix`; loopback port 64556; PostgreSQL 16 Alpine; auto-remove; memory-backed data; no existing volumes.
- Cleanup status: **complete**. Verified the exact ID/name/label, auto-remove setting, and memory-backed storage before stopping this container only. Confirmed its ID no longer appears in Docker's container list. Recreate disposable infrastructure before reusing the saved runner connection state.

Subsequent bounded steps:

- Completed: About/Home/editorial seed restoration and admin-key environment/cache isolation, plus the additional fixture defects found by the backend run.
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
- [x] Initial verification introduced no application/test source changes. The later approved implementation changed only the backfill script and its tests.
- [x] Obtain approval for the first bounded implementation plan.
- [x] Implement and verify the approved fixes; append results here.
- [x] Confirm the implementation-verification container is removed.
- [x] Fix test isolation and verify every backend test case across runs.
- [x] Remove test-isolation containers and the temporary verification worktree.
- [x] Implement and verify the explicitly approved image/video fallback policy, dismissible admin notice, and independent retryable email queue.
- [x] Remove the fallback verification container and worktree; retain shared dependencies and existing app containers.
- [ ] Complete full repository/frontend release checks and separately authorized deployment/cutover work.

## Image/video fallback verification cleanup

Cleanup **complete**: verified container `atelier-fallback-verify-20261203-183926`, exact ID `76dc87c6e9fd73409f07625300f7f65f926fa084b339645c6cb756a36d2cca62`, task label `codex.task=atelier-r2-local-fallback`, auto-remove, 2 GiB memory-backed PostgreSQL storage, and absence of volume mounts before stopping only this container. Confirmed its exact ID is absent. All 26 feature source/test files matched the final verified snapshot before removing `/tmp/atelier-fallback-verify-20261203-183926`. Shared `.venv` and `frontend/node_modules` remain available; existing app containers were untouched.

Final feature results and deployment requirements are recorded in [the approved fallback plan](r2-local-fallback-alert-plan.md). Commit/push publication follows required hooks and excludes unrelated `.gitignore` edits.

Fallback publication hooks: Ruff and frontend lint passed without source changes. Secret scanning flagged six existing EN/BG translation labels (for example, “Secret key” and “Password”). Verified the exact public-label strings and recorded only their hashes as reviewed false positives in `.secrets.baseline`; secret detection remains enabled. No actual credentials were added or printed.
