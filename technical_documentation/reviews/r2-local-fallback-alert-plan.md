# R2 local fallback and failure alerts — implementation plan

Status: approved by the user; implemented and verified.
Date: 2026-12-03. Publication follows the required commit hooks.

## User requirements

- If cloud storage fails, save the media locally.
- Show an on-screen message with an accessible × dismiss button.
- Send an email about the cloud-storage failure.
- Dismissing the message must not remove the saved files or cancel the email.

The user confirmed **both images and videos**. The working interpretation is fallback after an R2 failure, rather than an unconditional second local copy when R2 succeeds.

## Existing behavior and constraints

- `image_service.process_image` saves local WebP variants only on `StorageConfigError`. Other storage errors clean up partial R2 uploads and are raised. No fallback warning is returned.
- Video transcodes stage locally, but an R2 upload failure currently marks the video failed and removes the staged files. The approved scope requires retaining usable processed MP4/poster files in durable local storage on R2 failure.
- `SaveConfirmation` already provides an accessible dismiss button; admin upload paths can follow that existing interaction pattern. The warning must accurately report a successful local save rather than claim the whole upload was lost.
- `ADMIN_NOTIFICATION_EMAIL` is the existing configuration field for the admin recipient. Do not silently choose a new address. Actual recipient/provider configuration must be verified before live delivery.
- Existing durable email delivery is specialized for `order_emails` and contact messages. A media failure is neither an order nor a contact message; do not fabricate either to reuse their queues.
- The current background tick already calls `drain_all_email_outboxes()`, so a media-alert drain can share that worker tick and the existing email provider. No new external queue service is needed.
- `resolveMediaUrl` passes absolute R2 URLs through and prefixes `/static/...` URLs with `NEXT_PUBLIC_MEDIA_URL`. While local fallback is enabled, that setting must resolve local media through the backend/static origin; pointing it at R2 would make fallback files appear missing.
- Static serving and persistent local media storage are required while local fallback is supported. Retiring `/static`, its proxy, or its volume is incompatible with this policy until an explicitly approved replacement is available.
- Another chat is modifying admin models/routes, email/config services, frontend API/locales, and migrations. Preserve its changes and coordinate overlapping file sections before editing.

## Approved implementation

1. **Save media reliably.** Attempt R2 storage; on a wrapped R2 configuration/upload error, clean up partial cloud uploads best-effort and save the complete processed media locally. Images keep all three variants. Videos retain processed MP4/poster in durable local media storage rather than the temporary transcode directory. Record local URLs only after the local save succeeds, respecting the existing video worker lease/ownership checks.
2. **Return truthful upload status.** A successful local fallback remains a successful media upload with a separate storage warning. If both cloud and local saving fail, return a real failure and do not create a successful image/video record. Preserve original staged input where necessary for recovery.
3. **Show the dismissible notice.** Use the existing admin notification interaction pattern, localized text, keyboard-accessible dismissal, and an announced status message. Suggested copy: “Saved locally. Cloud upload failed; the administrator will be notified.” Show it after the save is confirmed. Async videos surface the warning when their processing status reaches ready using local URLs. Do not promise email delivery if it could not be queued.
4. **Queue one admin email per affected upload.** Approved and implemented: a durable media-alert queue, separate from order emails, reusing the existing email provider and background delivery tick. Record safe media identifiers and the failure category; retry transient mail failures without making a successful local save fail. Do not send one email per WebP variant. No mail is sent to customers for this admin storage incident.
5. **Verify the failure paths.** Use fake R2 and fake email delivery with disposable databases/media: configured R2 succeeds; missing configuration/outage triggers local fallback; partial uploads are cleaned up; local write failure is reported accurately; warning dismissal preserves saved media; one email is queued per upload; transient mail failure retries. Cover async video completion, stale-worker ownership, and local/R2 URL resolution.
6. **Update the migration/deployment checklist.** Keep local volume/mount/proxy available, verify local media resolves through the deployed public URL, and document later backfill of fallback files. Do not introduce automatic cloud re-upload or local-file deletion without a separate agreed plan.

## Implemented architecture

- **Local media:** retain the existing persistent `STATIC_FILE_PATH/products` storage and public static serving. Write complete processed variants before committing their local URLs. Video originals remain private staging files; only processed outputs belong in public media storage.
- **Email/warning record:** add a `media_storage_alerts` table for upload operation ID, media kind/owner identifiers, safe failure category, recipient, delivery state, attempts, retry/lease timestamps, and creation/update timestamps. It has no dependency on an order or contact record. A unique upload-operation key prevents one message per derivative or duplicate worker attempt.
- **Delivery:** a new media-alert service reuses `get_email_provider()` and the existing retry/claim pattern. Add its drain to `drain_all_email_outboxes()`. Successful local saving must not be rolled back by an alert enqueue/send failure. If the recipient is unset or queuing fails, expose that accurately in the warning and log it; do not claim an email was sent.
- **Admin response:** the optional notice is carried as JSON in `X-Media-Storage-Warning`, containing a stable operation ID, warning code, and notification state. Existing response bodies and success statuses remain compatible. CORS exposes this header to the browser. Public storefront responses contain normal media URLs and no administrative notice. Both video polling and the editor's initial product response expose a completed-video notice, covering processing that finishes before polling begins.
- **Admin screen:** use one dismissible notification in the shared admin layout, following the existing notice interaction. Upload responses and video-status polling feed that notice. Deduplicate by operation ID so repeated polling does not reopen a dismissed warning, and keep it visible across a product-save redirect. Preserve EN/BG localization and keyboard/screen-reader access.
- **Deployment:** keep `NEXT_PUBLIC_MEDIA_URL` pointed at the local/static media origin while R2 URLs remain absolute. Preserve the static mount, proxy, and persistent volume. Later cloud backfill remains an explicitly run operation.

Expected regions/files: image/video orchestration services, a new media-alert service and migration, admin response types/routes, the existing email drain integration, frontend admin layout/notice and API response handling/types, locale keys, and targeted tests. Other chats currently own overlapping main/API/config/locales/migration work; integrate only the approved regions and validate an isolated snapshot.

Observed migration chain: `20261203_0008` (GDPR) follows `20260820_0007`, and `20261203_0009` (product embeddings) follows `20261203_0008`. Verify the active migration head again before adding the alert migration; do not create a competing head or renumber another chat's migration.

## Verification and operational requirements

Scope and the persistent alert queue/admin notice architecture were explicitly approved by the user.

- Backend storage/media/route regressions: **140 passed, 1 expected Pillow warning**. Covers local image/video saving, partial cloud cleanup, static serving, truthful failures, private video-source retention, stale-worker handling, admin-only headers, queue deduplication, retry limits, suppression, and missing recipient configuration.
- Existing order-email and checkout-isolation checks: **16 passed**. These are distinct from the storage selection, for **156 backend cases** total.
- The editor-load video edge case is covered by an additional assertion in the fallback route tests; final focused rerun is recorded with the evidence artifacts below.
- Frontend: **11 passed** across the notice component, warning transport/URL resolution, and existing API-client tests. Keyboard dismissal, navigation persistence, duplicate polling, accurate email status, malformed optional headers, and unchanged success responses are covered.
- Frontend TypeScript checking and scoped ESLint passed. Scoped Python Ruff checks passed. Full backend/frontend suites were not rerun for this bounded feature; prior full backend results are in the R2 review.
- Tests used a disposable PostgreSQL 16 container, fake R2, fake email delivery, and an isolated worktree. No real email, R2 bucket operation, production migration, or local-volume retirement was performed.
- Migration `20261203_0010_media_storage_alerts.py` follows `20261203_0009`. Both prerequisite GDPR/embedding migrations were committed by the parallel work before publication.
- Apply the migration before running the updated backend. Configure the existing `ADMIN_NOTIFICATION_EMAIL` and a real email provider for live delivery. An unset recipient is explicitly reported as unconfigured; queued alerts can send once the recipient is configured. Provider/recipient delivery has not been tested live.
- Keep the static mount/proxy and persistent local-media volume. `NEXT_PUBLIC_MEDIA_URL` must resolve the local/static origin; absolute R2 URLs still pass through. Owner images with a retained local derivative use it so fallback uploads remain visible even with R2 configured. Automatic cloud backfill/local deletion is outside this change.

Evidence (temporary paths): `/tmp/atelier-fallback-final-pytest.log`, `/tmp/atelier-fallback-final-results.xml`, `/tmp/atelier-fallback-email-checkout-pytest.log`, `/tmp/atelier-fallback-email-checkout-results.xml`, `/tmp/atelier-fallback-video-editor-pytest.log`, `/tmp/atelier-fallback-alert-final-pytest.log`, `/tmp/atelier-fallback-alert-final-results.xml`, `/tmp/atelier-fallback-test-container.json`. Source verification used `/tmp/atelier-fallback-verify-20261203-183926`; cleanup is recorded in the main R2 review.
