# GDPR customer erasure and retention plan

Updated: 2026-12-03. **Status: implementation approved; core implemented and verified. Financial deletion remains disabled pending retention rules.**

## Recommended minimal scope

Keep the workflow inside the existing backend:

- One admin erasure endpoint with preview and execution.
- Explicit operations for known tables, using existing authentication and database transactions.
- One small persistent operation/status table for retrying analytics after a Postgres commit.
- Existing hourly cleanup loop; explicit retention settings and queries.
- Manual follow-up for external copies. No new service, broker, generic privacy engine, frontend redesign or analytics database migration.

The user approved the concrete minimal implementation plan with “go”, then authorized commit/push after verification. The user also confirmed that active delivery/return/refund/dispute work blocks execution. Financial retention fields and periods remain unconfirmed.

### Confirmed boundaries

- Resolve customer data across email, account ID and attributable anonymous sessions.
- Include orders, email, comments, users, sessions, contact messages, analytics and related financial/courier records.
- Preserve accounting evidence and unrelated people's records. Confirm retained billing fields and legal/business periods.
- Make requests repeatable, return meaningful counts and verify Postgres transactions/authentication/failure handling.
- Use disposable data only. Do not use production data, contact providers or modify R2 files/infrastructure.
- The initial inspection changed only this review. Approved implementation changes are recorded below; unrelated R2 and product-recommendation work remains separate.

## Baseline inspection: existing functionality versus missing work

| Area | Current evidence | Assessment |
| --- | --- | --- |
| Consolidated workflow | No route/service composes identity resolution, every store, exceptions and completion reporting | Missing |
| Postgres transactions | app/database.py:get_db uses a psycopg pool, autocommit disabled, commit on success and rollback on exception | Existing; reuse |
| Admin authentication | app/dependencies/auth.py:require_admin checks current DB-backed admin status through session-bound JWT, or existing Bearer API key | Existing; reuse and verify at the new endpoint |
| Email helper | gdpr_service.anonymize_order_emails accepts a caller connection; repeat/rollback behavior verified on disposable Postgres | Existing but incomplete: scrubs all recipients, including unrelated admin addresses; does not stop queued sends or scrub error text |
| Suppression cleanup | gdpr_service.age_out_suppressed_emails uses Postgres intervals; 365-day argument default | Existing helper, no application caller; policy/scheduling missing |
| Analytics helper | gdpr_service.anonymize_analytics_subject delegates to JSONL/DuckDB anonymization; caller found in tests only | Existing but incomplete: residual identifiers and separate transaction boundary |
| Contact cleanup | contact_service.cleanup_old_contact_messages called by main.cleanup_runtime_records; configurable default 365 days | Existing; preserve, confirm period and test boundaries |
| Session cleanup | database.cleanup_expired_sessions already runs hourly; session deletion cascades carts/current consent | Existing; add subject revocation and handle other session-keyed data |
| Analytics cleanup | JSONL/DuckDB age-out already wired hourly; default 395 days | Existing but skips stored-data cleanup when analytics is disabled |
| Financial features | Accounting documents, refunds, COD settlement, returns, reconciliation, period close/export/acceptance, inventory and COGS exist | Existing; preserve and add GDPR regression checks |
| Retention/status | No consolidated order retention policy or durable GDPR operation record | Missing; minimal additions require approval |
| Requester verification | Privacy policy says identity may need verification; no dedicated verification workflow found | Admin verifies the request outside this endpoint; no new public verification system proposed |

Sources: app/services/gdpr_service.py; app/database.py; app/dependencies/auth.py; app/main.py; app/config.py; contact/email/analytics/auth/order/payment/return/accounting services; current Alembic migrations and relevant tests.

## Corrections needed in the existing OpenSpec change

The inspected artifacts are openspec/changes/gdpr-data-erasure/proposal.md, design.md, tasks.md and the gdpr-erasure, gdpr-retention-sweep and gdpr-admin-api capability specs.

1. **SQLite assumptions are obsolete.** Runtime is Postgres, schema ownership is Alembic and tests use disposable Postgres databases. Historical SQLite descriptions in CLAUDE.md are not current implementation evidence.
2. **Three order children is incomplete.** There are 16 direct order FK dependencies with NO ACTION, CASCADE and SET NULL behavior.
3. **Blanket immediate billing erasure is not established as lawful.** Keeping totals alone may not preserve required invoice identity/evidence. Confirm field-level retention first.
4. **Contact fields cannot be NULLed.** Name/email/message are NOT NULL with length checks; delete rows or use valid placeholders.
5. **Session-keyed data is in scope.** Reactions/toggle history remain browser-linked after session deletion; saved products also exist now.
6. **Analytics exists and is required.** Shared openspec/specs/funnel-analytics/spec.md requires removal of every linkable identifier. The GDPR design's analytics non-goal contradicts it.
7. **One transaction cannot cover every store.** Filesystem JSONL, DuckDB, providers and export files are outside Postgres.
8. **No-schema-change is not a settled premise.** The recommended durable retry/status record requires one Alembic addition.
9. **Code rollback cannot reverse erasure.** Reverting application code does not restore erased data. Backup restoration needs an erasure reapplication procedure.

Local OpenSpec artifacts have been updated to the approved Postgres plan. The repository ignores /openspec/, so they remain local planning metadata. Broader unrelated documentation cleanup is excluded.

## Inspection verification performed

### Disposable Postgres

Created a unique gdpr_plan_probe_* database on loopback Postgres, applied all migrations and removed that exact database in a finally block. No application startup, schedulers or provider calls ran. All customer rows were synthetic, with example.invalid addresses.

- Server: **Postgres 16.14**. Applied Alembic head: **20260820_0007**.
- Inspected live pg_catalog/information_schema FK definitions, columns, constraints, indexes and triggers.
- This verifies the repository's migrated schema, not production's actual catalog or data.

| Probe | Result |
| --- | --- |
| NULL orders.customer_email | NotNullViolation |
| NULL orders.session_id | NotNullViolation |
| NULL contact name/email/message | NotNullViolation on name; catalog confirms all three are NOT NULL |
| Shared email/Google-ID placeholder on two users | First accepted; second UniqueViolation |
| Delete referenced user | ForeignKeyViolation; catalog confirms both session and order references block deletion |
| Delete order with email child | ForeignKeyViolation |
| Existing email helper twice | Counts 1, then 0 |
| Existing email helper then caller rollback | Original recipient preserved |

Temporary catalog/probe evidence: /var/folders/r6/s1xxv34n4fn70wbrc4cq4hqw0000gn/T/atelier-gdpr-plan-7p99q8_k/postgres-evidence.json. Conclusions are recorded here so this temporary path is not required for review.

### Disposable analytics

Used isolated temporary JSONL/DuckDB files and injected local settings; no real analytics files or application database were used.

- First anonymization count 1; repeated count 0.
- user_id and order_id became NULL in both stores.
- **Residual identifiers remained:** event_id = purchase-probe-order and page_path = /en/orders/probe-order in both stores.
- Current record_purchase_confirmed generates the purchase event ID format. The path was a synthetic input accepted by the existing model, not an observed production path.
- Disabled analytics cleanup returned 0 and left the expired synthetic event stored.

Temporary evidence: /var/folders/r6/s1xxv34n4fn70wbrc4cq4hqw0000gn/T/atelier-gdpr-analytics-probe-tliadzoi/evidence.json.

The consolidated workflow does not exist, so it has not passed feature tests. Existing contact/analytics/auth/accounting/returns tests were inspected, not run as a full suite. The matrix below is planned validation, not claimed passing coverage.

## Personal-data inventory and proposed handling

Proposed removals depend on approved scope and retention/active-case exceptions. Record linkage does not authorize removing unrelated staff, supplier, accountant or recipient identity.

| Store | Linkage and personal data | Proposed treatment |
| --- | --- | --- |
| orders | Customer email/name; phone/address delivery JSON; notes; account/session IDs; return token; courier identifiers, tracking/label URLs, errors | Preserve order number/dates/totals/currency/status, financial and shipping evidence, item snapshots and accounting version references. Remove dispensable contact/free text; revoke return token and unlink browser/account access. Retain justified active-case/financial fields only |
| orders.invoice_profile_json | Legal name, billing address/country, invoice email, VAT/business identifier, purchase note | Retain accountant-required billing identity for the approved purpose/period. Remove dispensable email/note when permitted; tax/business identifiers can also be personal data |
| orders.accounting_snapshot_json | Duplicates entire invoice profile, plus item/country/payment/tax-setting snapshots | Apply the same billing decisions to the nested copy. Preserve financial/item/country evidence rather than clearing the whole snapshot |
| order_items | Order linkage, immutable product name/price/quantity and allocation/backorder quantities | Preserve financial and fulfillment quantities; do not rename purchased catalog snapshots or change stock |
| order_emails | Order, recipient, provider/skip/error reason | Scrub subject recipient and dispensable customer content in reasons. Preserve unrelated admin recipient addresses. Stop pending customer sends; separately handle admin notifications whose rendered content includes customer data |
| order_email_send_claims | Order/event/lease state, no recipient/body columns | Coordinate active sends; preserve sent deduplication and avoid reopening sent claims |
| suppressed_emails | Plain email key, reason/time | Confirm minimum do-not-contact purpose/basis and duration. Do not delete by default on erasure or age out permanent objections merely because old |
| users | Email, Google ID, name/avatar, login metadata, account ID | Minimal option: unique stable placeholders for required email/Google ID, clear optional profile/unneeded login data and revoke sessions. Retained account IDs remain pseudonymous data needing a purpose/expiry |
| sessions | Browser/user identity, locale, creation/expiry | Revoke confidently attributable sessions after capturing original identifiers |
| analytics_consents; cart_items | Current session consent/cart history | Delete with attributable sessions; capture counts before cascades; never transfer an erased cart |
| user_saved_products | Account/product preferences | Delete for confirmed subject accounts; placeholder updates do not cascade deletion |
| comments | User/session, public display name and free-text body | Delete matched comments; do not infer authorship from display name or body text |
| reactions; reaction_toggle_log | Session-linked behavior | Delete explicitly for attributable sessions; no session FK cascade |
| contact_messages | Email/name/free text/IP/mail error and durable forwarding state | Simplest option: delete confirmed submissions, subject to active support/returns/claim exceptions. Coordinate forwarding; a shared IP is not customer identity |
| payment_rate_limit_events | Raw key scoped as session/order/IP | Remove confirmed session/order buckets when eligible; do not remove all shared-IP records. Existing two-day age-out is request-triggered and needs idle-store scheduling |
| payments | Order, Stripe IDs, amount/currency/status; provider_details currently includes checkout URL | Preserve reconciliation/refund/accounting references; remove expendable checkout URLs/tokens; explicitly review payload fields |
| payment_events; payment_refunds | Order/payment/provider dedup IDs, details/reasons/failure/admin notes, staff actor | Preserve amounts/status/times/dedup; remove dispensable customer payload/free text without blanking unrelated admin identity |
| stripe_events | Event dedup key, optional order ID, type/time; no raw webhook payload column | Retain necessary deduplication; handle unenforced order linkage separately |
| stripe_balance_transactions | Intent/charge/refund/dispute/payout references and imported raw_row_json; no order FK | Resolve through confirmed financial references. Preserve gross/fee/net/currency/date/payout evidence; minimize customer content. Never delete an entire shared payout/import |
| order_courier_events | Order, request/response/error JSON, actor | Remove expendable recipient identity/links; retain required cost/shipment/claim evidence. Existing courier redaction removes secrets, not customer PII |
| order_returns; order_return_events; cod_settlements | Order/refund/claim linkage, notes/payload/reference and staff identity | Preserve financial amounts, workflow dates/status and settlement evidence. Remove customer free text when eligible; erasure must not close cases/refund/restock |
| accounting_documents | Order/refund/original-document chain, dates/numbers/totals/VAT JSON, notes/external file reference | Preserve required invoice/credit-note evidence and lineage. Review customer data in notes/JSON/referenced files. Existing service manages references, not certified fiscal issuance |
| expense_evidence; inventory_adjustments; inventory_movements; cogs_ledger | Direct/soft order links, financial/stock/cost/reversal evidence, notes/metadata, supplier/staff identity | Preserve evidence and provenance; remove only dispensable customer content from matched records, not unrelated supplier/staff data |
| finance_audit_events; finance_exceptions; inventory_exceptions; admin_alerts | Direct FK or target/source IDs, before/after JSON and messages/reasons | Explicit target-type/ID matching; minimize customer content while retaining justified evidence. Existing finance audit redaction handles nested bank keys only |
| finance_export_packages and XLSX/CSV/manifests | Period/version file references; copies of document/expense/exception/ledger content | Establish actual subject content and accepted immutable evidence. Do not delete a multi-customer package or silently rewrite accepted checksummed exports |
| Analytics JSONL/DuckDB | Session/user/order IDs, properties, purchase event ID, paths, timestamps and behavior | Minimal recommendation: delete matching raw events from both stores; keep only justified genuinely non-identifying aggregates. Current pseudonymization is incomplete |
| Mail inbox/provider, Stripe, couriers, accountant, logs/backups | Sent bodies, provider files/labels, invoices and historical copies | Manual follow-up/retention evidence. Local success must not claim external erasure; provider/infrastructure integration is excluded |

## Actual Postgres dependency and mutation rules

### Direct order dependencies at the migrated head

| Behavior | Tables |
| --- | --- |
| NO ACTION: delete children before order | order_items, order_emails, order_email_send_claims |
| CASCADE: significant evidence can disappear | payments, payment_events, payment_refunds, cod_settlements, order_returns, order_return_events, order_courier_events, admin_alerts |
| SET NULL: evidence survives but loses order linkage | accounting_documents, expense_evidence.linked_order_id, inventory_adjustments, inventory_movements, cogs_ledger |

Also cover documents' refund/original-document links, refunds/events' payment links, returns' event/adjustment links and soft links such as stripe_events.order_id, finance target IDs, inventory source IDs and order_item_key. FK success alone does not establish safe retention/provenance.

- orders.customer_email and orders.session_id require non-NULL replacements. Use a clearly non-deliverable contact marker and stable non-session browser placeholder; send paths must explicitly refuse erased recipients.
- orders.user_id may be NULLed when customer linkage is no longer required. User deletion is blocked while NO ACTION references remain.
- users.email/google_id are UNIQUE NOT NULL; placeholders must be unique/stable per row. Profile fields are nullable.
- Contact name/email/message have NOT NULL/length checks. Prefer row deletion rather than migrating just to permit NULLs.
- JSON columns are TEXT. Preserve valid JSON and expected shape; do not insert a plain erased marker into parsed JSON fields.
- InvoiceProfile requires legal name, billing address and invoice email. A partly stripped profile can fail API validation. Confirm its retained representation and test serializers/frontend rendering; do not assume user placeholders pass invoice-email validation.
- idx_order_emails_sent_unique is partial uniqueness on order/event where sent. Recipient updates preserve it; status/claim mutations can change delivery behavior.
- Updated-at triggers mean unconditional rewrites change timestamps/counts. Use NULL-safe IS DISTINCT FROM guards so retries change neither completed rows nor financial timestamps.
- Preserve order item allocation/backorder checks, immutable quantities and inventory/COGS history.
- No dedicated orders/contact email matching index exists; user-email uniqueness is case-sensitive. Measure disposable query costs before proposing a narrow index, rather than adding one automatically.

## Identity resolution without a generic framework

1. Require verified primary email or user ID for execution. Session IDs are supporting evidence, not permission to erase everyone using a browser.
2. Proposed email rule: trim/case-insensitive matching, without Gmail dot/plus removal, fuzzy matching or substrings. Surface case-variant accounts for review instead of merging automatically.
3. Resolve primary account, directly matching customer-email orders, and attributable user-linked orders/sessions/comments/saved products. Capture original identifiers before scrubbing.
4. Derive historical session candidates from matched orders/comments even when session rows expired/rotated. Login backfills old anonymous orders to the account, but not old anonymous comments. Activity without durable attribution cannot be claimed erased.
5. Check candidate sessions for other accounts/differently identified customers. Stop on ambiguity; never recursively union another person's account merely through a browser link.
6. Invoice-recipient/admin-recipient email is supporting evidence, not an automatic customer anchor; it may belong to an accountant/shop owner.
7. Match contact by confirmed email; financial/audit records through approved target types and order/payment/refund/return/provider IDs. Do not erase arbitrary text/JSON search hits.
8. Preview shows scope evidence, matched counts, retained categories and conflicts. Unknown identifiers are safe no-match results, not reasons to broaden the search.

Mismatched email/user ID must not silently union two people. Additional email aliases require confirmed attribution. Shared IP or display name is never identity proof.

## One endpoint and one small status record

**POST /v1/admin/gdpr/erasure**, retaining the existing proposed path. Request: primary identifiers, optional supporting session IDs and explicit preview/execute mode. Execution uses an opaque operation/idempotency ID; reuse rejects different subject/scope input. Preview commits no customer mutation.

Reuse require_admin, response envelopes and threadpool patterns. Scope/result responses use no-store headers. Require JSON and verify cookie/CORS/cross-origin behavior; review an endpoint-specific CSRF/origin safeguard if testing shows a need. Existing middleware may create/refresh the caller session on rejected requests, but must not mutate the customer's records.

Per table/store report **matched, changed, deleted, retained, blocked and pending** counts. Count cascade children explicitly; count one logical analytics event once and report physical JSONL/DuckDB counts separately. Matched unchanged records are not newly erased records.

### Minimal status schema, proposed for approval

One Alembic table holding opaque operation/idempotency ID, versioned resolved target IDs, phase/status, counts, retention/exception summary, executor type/user ID and timestamps. Store minimal identifiers needed for retry; restrict access; omit raw email/body/address/provider payloads. Define the retry record's own retention. No generic audit subsystem or separate queue.

Proposed small progress vocabulary: preview, local_committed, retry_required and complete, with explicit retention/manual-follow-up details. Same-ID retries return cumulative operation progress and distinguish newly changed rows for that attempt from saved original counts. Only local mutations and their local completion record are atomic; an independent failure record must not claim a rolled-back attempt committed.

The client retains/reuses operation ID. After identifiers are scrubbed, a new original-email request can return no matches; it must not assert an earlier operation's analytics/external work completed. Automatic original-email lookup after erasure would require additional privacy-sensitive lookup design and is excluded from the minimal scope.

### Execution sequence

1. Authenticate, validate consistent identifiers and recompute preview facts. Preview can become stale and is not a lock.
2. Lock resolved existing rows consistently, check ambiguity/active work, and persist pre-erasure targets in the same Postgres transaction as customer mutations.
3. Revoke attributable sessions/consent/access tokens, stop pending sends and run explicit table scrubs/deletes. Preserve justified data and atomically save counts/status. All Postgres helpers share one caller connection without independent commits.
4. Commit Postgres, then clean analytics using saved identities. Record completion or retry-required status. A small callback in the existing loop can retry the same operation.
5. Return truthful local completion, analytics progress, retention exceptions and manual external follow-ups. Full completion requires every automatic store to succeed or have a documented retention exception.

### Failure and concurrency requirements

- Postgres failure before commit rolls back customer mutations and completion/count receipt.
- Lost response after commit retrieves saved progress using the same operation ID.
- Restart/analytics failure retains scope; resume pending analytics without repeating completed financial mutations.
- Existing row locks do not stop every concurrent insert. Verify checkout/OAuth/comments/webhooks/purchase events/courier writes at the actual seams. Status checks only protect writers that consult them; do not assume a status row alone solves races.
- Current email/contact senders capture data then release DB connection before network delivery. Database scrubbing cannot retract in-memory/sent content. Stop new sends, coordinate/wait for active claims and report irretractable delivery honestly before claiming completion.
- Current DuckDB lock is process-local; JSONL append/rewrite and rebuild are not one coordinated operation. Verify append/rewrite races, fixed temporary filenames, malformed input and rebuild deletion. Choose the smallest safe coordination for the real deployment; any new cross-process architecture requires approval.
- Do not swallow analytics failures and return a full-success response. External provider/mail/accountant copies need separate follow-up evidence.

## Financial retention: fields and periods are pending

Preserving totals does not prove the invoice's required identity was retained. The shop/accountant must confirm exact fields, lawful purpose, duration and start date before removing potentially required billing data.

| Category | Planning treatment until confirmed |
| --- | --- |
| Totals/items/currency/tax versions/dates/settlement/refund/COGS evidence | Preserve; establish expiry/purpose |
| Invoice legal name/address/tax identifiers and original invoice/credit-note evidence | Do not erase automatically until accountant confirms field-level rules |
| Notification email/avatar/ordinary delivery contact/unnecessary notes and raw payloads | Candidates for removal once not needed for active contract/case or legal obligation |
| Active shipment/awaiting production/return/refund/dispute/courier claim/unsettled COD | Retain only necessary fields with reason/review date; erasure must not cancel/refund/restock |
| Closed/exported/accepted finance period and accepted export copies | Preserve required provenance/immutable evidence until its own expiry; no silent rewrite/re-hash |

These financial features already exist. The additions are privacy-aware handling and retained/blocked reporting, not replacements. Finance period status is useful evidence but is not a statutory legal hold by itself.

## Retention cleanup in the existing loop

Use explicit per-family configuration/cutoff queries, not a policy language. Preserve current session/contact cleanup, correct disabled analytics cleanup, wire approved suppression/rate-limit rules and add financial cleanup only when rules are approved.

| Family | Current behavior | Confirm before activation |
| --- | --- | --- |
| Orders/financial evidence | No consolidated sweep | Period by evidence class; exact retained fields; anchor/date/year-end rule and legal basis |
| Returns/refunds/disputes/COD/claims | Existing workflows | Active-case exception/review date and post-close period |
| Contact messages | 365 days from creation, scheduled | Keep/change 365 and support/withdrawal/claim exceptions |
| Analytics | 395 days from event time, scheduled only while enabled | Keep/change 395; raw-event deletion on erasure; stored-data cleanup while disabled |
| Suppression | 365-day helper default, unwired | Temporary bounce versus permanent objection, plain/hash retention and duration |
| Sessions/carts/consent | 30-day sliding and 180-day absolute lifetime; expired cleanup hourly | Keep limits; subject revocation and cleanup at absolute cap |
| Comments/reactions/saved products | No consolidated age-out | Feature lifetime and immediate attributable subject erasure |
| Payment rate limits | Two days, request-triggered | Scheduled expiry; shared-IP security retention |
| Email delivery/error history | No consolidated age-out | Period from terminal event; necessary dedup retention |
| GDPR status evidence | Proposed new row | Retry-scope expiry, minimal receipt period and failed-operation handling |
| Exports/documents/inbox/providers/logs/backups | Actual external/infrastructure retention unverified | Owner, duration, access limits, manual follow-up and restore reapplication |

### Sweep safeguards

- Start with preview eligibility. **Automatic financial hard deletion stays disabled** until periods, fields and holds are approved.
- Determine expiry for the retained dependency group. An old order cannot be deleted while a newer credit note/refund/claim/export requires its evidence.
- Recheck active workflows/holds inside deletion transaction. Account for all CASCADE/SET NULL effects, soft links and surviving provenance.
- Use bounded batches; record blocked records and isolate each cleanup family's failures. Existing loop catches errors, but one failure currently stops later families in that tick.
- Report per-family mutation/retention/error counts. Use UTC for runtime instants and explicit approved business timezone/anchors for calendar-year rules.
- Backup/export expiry and restore reapplication remain operational follow-ups; no R2 or backup infrastructure change is included.

## Implementation sequence after approval

| Step | Work and intended files | Acceptance condition |
| --- | --- | --- |
| 1 | Update this review and openspec/changes/gdpr-data-erasure; align applicable analytics/shared specs | Remove SQLite assumptions; settle identity, fields, periods and completion semantics |
| 2 | app/models/admin.py, one Alembic status-table revision, narrow app/config.py settings | Approved preview/execute/idempotency/count contracts and no destructive default |
| 3 | Explicit resolver/preview helpers in app/services/gdpr_service.py | Deterministic scope, conflicts reported, original targets captured, exact counts |
| 4 | Transactional local erasure in GDPR service; only necessary email/contact/auth/order seams | Shared connection, rollback, financial integrity, no old-token access or new sends |
| 5 | app/services/analytics_service.py, GDPR service, existing retry/cleanup hook | Both stores cleaned, hidden identifiers removed, disabled-store handling and interrupted retry verified |
| 6 | app/routes/admin.py using current admin/threadpool/response patterns | Admin-only preview/execute/no-store/errors/count/retry behavior |
| 7 | app/main.py and explicit cleanup functions/settings | Existing loop, bounded/failure-isolated cleanup; financial deletion off until approved activation |
| 8 | Focused GDPR/Postgres/real-middleware tests; review/OpenSpec/operations updates | Matrix passes; periods/retained categories/manual work/activation documented |

The approved core application/migration/test work is now implemented as described below. No financial hard-deletion implementation or activation is included while its policy is pending.

## Required validation matrix

Use unique disposable Postgres databases and temporary analytics/export files. Mock mail/Stripe/courier calls. Current shared fixtures are changing separately; verify latest fixture behavior and use a unique test database base name so another session's template/worker databases are never reused/dropped.

| Area | Cases |
| --- | --- |
| Identity | Email-only guest; user-only account; old anonymous plus logged-in data; rotated/expired sessions; proven aliases; case variants; conflicting email/user; shared browser/IP; admin/invoice recipient; unresolvable history |
| Authentication | Invalid/missing key; non-admin JWT even with key; valid admin JWT/key; forged/expired/revoked token; DB demotion; wrong session; preview access; failures do not mutate target data |
| Transactions | Inject failure after meaningful mutation and at commit; no partial customer changes/success receipt; correct cascades/counts; one connection and no hidden commits |
| Repeat/retry | Same ID; lost response; restart after commit; conflicting input for same ID; fresh email no-match is not prior completion; two user placeholders do not collide; unchanged timestamps stay unchanged |
| Financial integrity | Both invoice copies consistent; retained fields; totals/items/currency/tax settings; Stripe dedup/refund/reconciliation; COD/returns/disputes/production; stock/reversals/COGS; credit-note lineage and closed/accepted exports |
| PII coverage | Order/nested invoice/courier/audit/error/free-text content; tokens/links revoked; unrelated staff/supplier/recipient identity intact; referenced-file follow-ups recorded |
| Analytics | Both stores; purchase event IDs/path links; malformed input; rebuild/append/rewrite failure/races; disabled stores; logical counts not doubled; retries do not restore identifiers |
| Send/write races | Queued/claimed/in-flight order/contact mail; checkout/OAuth/comments/webhook/courier writes during erasure; no marker send or captured customer-data emission after completion |
| Retention | Exact cutoff/year end/leap year/timezone; newer related document; active return/refund/dispute/claim/production; accepted export/hold; idle stores; one family fails without stopping others; bounded batches |
| Completion/audit | Local/analytics/external/retained/pending distinction; redacted logs/new receipts/errors; unrelated customers and multi-customer export packages unchanged |

Run focused meaningful tests, then relevant existing auth/order/payment/returns/accounting/contact/analytics/lifespan regressions and required backend lint/checks. Full-suite validation belongs after cross-domain implementation, not this documentation-only review. Count-only helper tests cannot establish full customer erasure.

## Decisions and remaining work

| ID | Decision | State |
| --- | --- | --- |
| D1 | Minimal in-backend endpoint/explicit queries/existing auth-loop/small status record | Approved; implemented |
| D2 | Financial fields/periods/anchors/exceptions | Pending; asked whether accountant-approved rules exist, no answer recorded |
| D3 | Conservative email/ambiguous session matching | Approved plan implemented; ambiguity blocks execution |
| D4 | Eligible contact/comments/preferences/behavior deletion; session/token revocation | Implemented; user confirmed active-case blocking; customer endpoint excludes admins |
| D5 | Delete matched raw analytics instead of partial pseudonymization | Approved plan implemented |
| D6 | Minimal suppression/permanent objection handling | Pending; no blanket 365-day deletion approved |
| D7 | External/export/log/backup and GDPR receipt retention | Pending; manual follow-up initially |
| D8 | Automatic financial deletion activation | Pending; no default statutory period approved |

Next pending decision: obtain accountant field/period/start-date rules before financial deletion or removal of potentially required invoice identity. The core implementation is approved; do not ask for its authorization again.

Replacing Google ID allows a later sign-in to create a fresh account. Erasure is not automatically an account ban. Confirm re-registration and current/last-admin protection; never silently disable the shop's only administrator.

## Unrelated changes preserved

At start: scripts/backfill_media_to_r2.py, tests/test_backfill_media_to_r2.py, technical_documentation/reviews/2026-12-03-r2-verification.md and untracked codex/. Additional unrelated fixture/test changes appeared during inspection: conftest.py, tests/realapp/conftest.py, tests/realapp/test_order_routes.py, tests/test_fixture_isolation.py and tests/realapp/test_fixture_isolation.py. None were edited or reverted by this work. Disposable probes bypassed shared fixture provisioning.


## Implemented behavior and handoff

- POST /v1/admin/gdpr/erasure defaults to preview; execute requires a stable operation UUID. Existing DB-backed admin JWT/API-key authentication is reused, with no-store result headers.
- Conservative email/user/session resolution reports contradictions, shared sessions, unlinked supporting sessions and separate invoice-contact candidates. It excludes admin accounts.
- User-confirmed active delivery/return/refund/dispute/claim/unresolved COD settlement and in-flight mail/contact forwarding block execution. Preview still returns affected and blocked counts.
- Eligible customer profile, comments/contact, carts/consent/saved products/reactions/rate-limit buckets are removed or scrubbed. Sessions and payment return tokens are revoked. Unrelated recipients, staff/suppliers and shared-IP records remain intact.
- All local mutations and their progress receipt commit atomically. Row/advisory locks coordinate session writes and notification claims; late writes through erased sessions/accounts are refused.
- One operation table saves minimal retry target IDs, keyed request fingerprint, actor, counts and status. The fingerprint uses a domain-separated key derived from the existing JWT secret; it is not an original-email lookup index.
- JSONL/DuckDB raw analytics deletion covers IDs and path links, uses thread/process file coordination, and reports logical versus physical counts separately. Interrupted analytics cleanup is retried from the existing hourly loop; failures return retry_required (HTTP 202), not complete.
- Retained financial records/identity and external-copy follow-up produce review_required. Financial/audit free text and unknown provider fields are retained for review rather than being guessed away. Known courier recipient fields and expendable access links are scrubbed while cost evidence remains.
- Counts are cumulative operation results; repeated=true identifies a retry/retrieval rather than another local deletion. A retained row may also have changed fields, so retained and changed counts are not mutually exclusive.
- Cleanup keeps current contact/session/analytics periods, ages stored analytics even when ingestion is disabled, cleans idle two-day rate limits and isolates cleanup-family failures. Financial hard deletion and blanket suppression expiry remain disabled.

### Migration and use

Apply the new Alembic revision **20261203_0008** through the existing migration procedure before deploying this code to the intended application database. It adds only gdpr_erasure_operations and its indexes. Application startup still requires the current migration head. No application/production database migration or deployment was performed here.

Preview body:

    {"mode":"preview","email":"customer@example.com"}

Execute body after the operator verifies identity, scope and active/manual cases:

    {"mode":"execute","operation_id":"a5c79015-73f7-4a37-bb92-7ad3aa31848b","email":"customer@example.com"}

Reuse that exact operation ID and identity on retry. Keep it with the privacy-request record. A new request ID/email lookup after scrubbing is not proof that an earlier operation's pending work completed.

### Still pending

Financial fields/periods/anchors/holds, suppression policy, operation-scope/receipt expiry and external/export/log/backup policies remain unresolved. There is no configuration switch that silently enables financial deletion. The user requested a focused local note at **.codex/pending/gdpr-financial-retention.md**; it contains current retained stores, the accountant questions and activation steps. .codex is ignored by the repository; the same material is captured in this tracked review.

### Verification

- Initial dedicated GDPR service run: 28 passing checks; service coverage 85% (above the 80% requirement).
- Real-session/auth run: 17 passing checks, including the new GDPR route test and existing hardened-session tests.
- Added further tests for local commit failure, receipt-commit failure after filesystem deletion, duplicate event-copy counts, invoice-contact ambiguity, user-ID matching and unlinked session scope.
- Full backend verification passed in a frozen checkout of committed foundation f098470 plus only the GDPR changes: **1,832 passed, 2 skipped** across four parallel shards (221/538/538/537 collected tests, two workers each). Real-middleware tests were isolated from fake-middleware unit suites. Each shard used ENVIRONMENT=test and a unique disposable Postgres database. Shared live-workspace runs exposed unrelated migration-head drift and fixture mixing; the final frozen runs avoid those moving inputs. Logs: /tmp/atelier-gdpr-frozen-shard-1.log through shard-4.log.
- Changed-code Ruff and targeted type checks pass. R2 files/infrastructure and unrelated recommendation changes are not included in the GDPR commit.


### Commit boundary

The GDPR commit is built from the verified snapshot. Concurrent R2 changes in shared app/main.py and app/routes/admin.py are preserved in the original working tree and excluded from the GDPR commit. Local /openspec/ updates and .codex/pending/gdpr-financial-retention.md remain ignored planning notes; this tracked review carries their implementation and pending-policy information.

Final dedicated GDPR service coverage in the successful shards: **86.28%**. Changed-code Ruff and formatting checks passed for 20 Python files; targeted type checks passed for the four core modules.
