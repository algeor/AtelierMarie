# Product recommendations: findings and implementation plan

Reviewed: 2026-12-03. Branch: `suggestions-for-you`.

**Status: Both stages complete and verified; OpenSpec 29/29 tasks complete.** Continue
`openspec/changes/add-product-recommendations-engine/`. No feature code,
dependencies, schema, infrastructure, or existing OpenSpec artifacts were changed
by the initial review. Implementation changes and verification are recorded below.

## 1. Findings: what exists and what is missing

| Area | Confirmed existing behavior | Remaining work |
| --- | --- | --- |
| OpenSpec | Proposal, design, three capability specs, 29 unchecked tasks | Reconcile tasks against code and approved decisions; do not create another change |
| Database | Postgres, psycopg connection pool, Alembic-owned schema | No embedding table, vector extension declaration, or recommendation migration found |
| Public API | Product listing/detail/search; saved-product routes | No `/{product_id}/recommendations` route |
| Backend service | Localization, public eligibility, taxonomy resolution, pricing, orderability, batch media hydration | No recommendation candidate loader or ranking service |
| Models | Python and TypeScript `ProductResponse` and `ProductListResponse` | Reuse these shapes; a new recommendation-specific product model is unnecessary |
| Frontend API | Typed facade, real HTTP wrapper, lazy mock module, encoded IDs and locale query parameters | No recommendation helper in real facade or mock |
| Detail page | Server-rendered product, safety/FAQ content, social section, product tracking, save button | No recommendation fetch or suggested-products section |
| Cards/grid | Localized navigation, prices, orderability, save/cart actions, responsive grid, scroll reveal | Reuse without redesign |
| Tests | Service/API product coverage; detail safety/SEO tests; API locale/mock tests | No recommendation-specific tests found |

Evidence and integration points:

- `app/database.py`: pooled Postgres connections, commit/rollback context, migration-head check.
- `alembic/versions/20260802_0001_initial_postgres_schema.py:41`: `products`, taxonomy tables, label assignments and indexes.
- Initial local Alembic script head was `20260820_0007`. A concurrent untracked GDPR migration appeared during review; the final read-only head check returned `20261203_0008`. Neither check establishes a deployed-database revision. Recheck the head before any later embedding migration.
- `app/services/product_service.py:157`: timestamp normalization.
- `app/services/product_service.py:289`: locale fallback.
- `app/services/product_service.py:315`: authoritative current orderability fields.
- `app/services/product_service.py:499`: public listing and batched hydration.
- `app/services/product_service.py:603`: public detail eligibility.
- `app/services/taxonomy_service.py:416`: batched taxonomy display resolution.
- `app/routes/products.py:231`: public detail route and 404 convention.
- `app/models/products.py:40` and `:136`: public product/list models.
- `frontend/lib/types.ts`: matching shared public product/list interfaces.
- `frontend/lib/api.ts:241` and `:264`: list/detail conventions.
- `frontend/lib/mock-api.ts:2116` and `:2185`: mock list/detail behavior.
- `frontend/app/[locale]/products/[id]/page.tsx:53`: detail-page integration.
- `frontend/components/products/ProductCard.tsx:27` and `ProductGrid.tsx:8`: existing cards/grid.

Repository searches covered backend, migrations, scripts, frontend and tests.
They found no recommendation implementation or embedding dependency/configuration;
the unchecked tasks alone were not used as evidence of missing code.

### Schema and visibility details

- Product IDs are text; stock has a nonnegative database constraint.
- `is_active` and `is_featured` are integer flags constrained to 0/1.
- Rank against `product_type_slug`, `category_slug`, and distinct
  `product_label_assignments.label_slug`; do not use the legacy free-text
  `products.category` column or localized display names for matching.
- Useful indexes already exist for active state, type, category and labels.
- Public detail currently permits every active product. There is no separate
  publication flag, image requirement, or stock requirement.
- Referenced retired taxonomy terms still display on public products. Do not
  introduce a new rule hiding products with inactive taxonomy terms.
- `_apply_orderability_fields` sets `can_order = is_active`,
  `available_now = stock > 0`, and zero-stock status to `crafted_later`.
  Every currently eligible candidate is orderable, including zero-stock items.

`CLAUDE.md` still contains SQLite/FTS5 and old test-fixture descriptions. Current
database code, migrations and the Postgres technical documentation establish the
actual stack. Do not port those older assumptions into this change or edit the
unrelated documentation in this scope.

### Frontend work and checkout preservation

- No tracked frontend modifications were present at inspection. Existing motion
  work is already integrated into `ProductCard`; its OpenSpec change has all
  tasks checked. No recommendation-specific frontend work was found.
- Cards already contain consent-gated impression/click instrumentation and save
  actions. Reuse them without adding tracking or using those signals to rank.
- Dirty files at inspection: root `conftest.py`, R2 backfill script/review/tests,
  `tests/realapp/conftest.py`, several auth/cart/order/integration tests.
- Untracked work includes `codex/`, the GDPR erasure review and fixture-isolation
  tests. These are outside this change.
- During review, concurrent edits also appeared in `app/constants.py`,
  `app/models/admin.py`, and a new
  `alembic/versions/20261203_0008_gdpr_operations.py`. They were not edited by this
  task and must be preserved; do not choose an embedding migration parent from
  the initial checkout snapshot.
- Do not edit R2 storage/media services, backfill scripts, R2 tests/review, GDPR
  code/docs, deployment files, or shared fixture work. Existing media attachment
  functions may be called; their implementation stays outside this plan.
- Recheck status/diffs before implementation and before each shared frontend edit.
  If an overlapping edit appears, coordinate its scope before editing that file.

## 2. Decision status and approval boundaries

Confirmed user constraints:

1. Continue the existing OpenSpec change, with rules first and semantics later.
2. Keep recommendations separate from selected-product responses.
3. Preserve crafted-later orderability and unrelated work.
4. Main product rendering must not depend on recommendation success.
5. No paid-service calls or production-data changes in tests.
6. No sub-agents. No implementation before approval.

**First decision to settle:** approve or adjust the Stage 1 plan below,
especially scoring and fallback. Approval would cover the named backend/API
and frontend changes, including the proposed streamed section.

All weights, limits, fallback choices, file additions and frontend placement
below are proposals, not accepted architectural decisions. Stage 2 is not
authorized by approval of Stage 1. Provider/model, storage, extension support,
refresh operation and costs require a later, separate decision before adding
any embedding dependency or migration.

## 3. Stage 1: rules and public contract — proposed

### Endpoint and response

`GET /v1/products/{product_id}/recommendations?locale=<en|bg>&limit=<n>`

Reuse `ProductListResponse` directly:

```json
{
  "products": [],
  "total": 0,
  "page": 1,
  "limit": 4
}
```

For nonempty responses each entry is a complete existing `ProductResponse`,
including localized taxonomy, effective pricing, public media and orderability.
Do not expose ranking scores, internal bilingual source fields or vectors.

| Request/result | Proposed behavior |
| --- | --- |
| No locale | `en`, matching product routes |
| Unsupported locale | Existing validation envelope, HTTP 422 |
| No limit | 4, matching the existing four-column desktop grid |
| Positive limit above 12 | Clamp to 12; return the effective limit |
| Zero, negative or non-integer limit | HTTP 422 with existing validation envelope |
| Unknown/inactive selected product | HTTP 404, existing `NOT_FOUND` / `Product not found` envelope |
| No eligible candidates | HTTP 200, `products=[]`, `total=0`, `page=1` |
| Fewer candidates than limit | Return available candidates; do not repeat products |
| Successful nonempty response | `total` counts all eligible candidates before truncation, including fallback candidates; `page=1` |
| Database unavailable | Standard HTTP 503 error envelope; frontend omits recommendations |
| Unexpected implementation error | Existing logged generic 500 handling; frontend omits recommendations |

This endpoint has no page parameter. `page=1` preserves the list model;
`total > limit` describes available candidates rather than promising a paging
interface. Ignore no known invalid inputs silently except the explicitly
specified high-limit clamp. Apply bounds in service calls as well as HTTP.

The high-limit clamp follows this change's API spec. The existing catalog
route instead rejects values over its own maximum; do not change that route.

### Eligibility and scoring

First require an active source product. Candidates must be active, publicly
viewable under existing detail rules, and have a different product ID.
Do not filter on `stock > 0`, image presence, category presence or retired terms.

Proposed weights:

| Signal | Points | Reason |
| --- | ---: | --- |
| Same nonempty product type | +50 | Primary product-to-product signal |
| Same nonempty managed category | +20 | Existing category/tier affinity |
| Shared distinct labels | +6 each, at most 3 labels (+18) | Useful thematic overlap; cap avoids label-heavy products dominating |
| Orderable | +4 | Commercial eligibility; crafted-later and in-stock get the same orderability boost |
| Available now | +2 | Small readiness preference; no stock-quantity bonus |
| Featured | +1 | Small merchandising preference |

Maximum rule score: 95. Orderability is currently a constant +4 for all active
candidates; retain it as an explicit domain signal and test its meaning.
Do not infer that zero stock means non-orderable.

Two missing categories do not count as a match. Labels are compared by distinct
slug, independent of assignment order and request locale.

Ordering, in sequence:

1. Products with any type/category/label overlap before products with no overlap.
2. Rule score descending.
3. `created_at` descending.
4. Product ID ascending, with explicitly stable ordering.

Creation date supplies the freshness tie-break already contemplated by the
design. Propose no time-decaying freshness points: elapsed time alone must not
shuffle rankings. Locale changes display fields, not recommended IDs/order.

Concrete ranking example for a candle source:

- Same type, same category, two labels, crafted later: `50+20+12+4 = 86`.
- Same type, same category, one label, in stock and featured: `50+20+6+4+2+1 = 83`.
- Different type, same category, three labels, in stock and featured: `20+18+4+2+1 = 45`.
- No overlap, in stock and featured: `4+2+1 = 7`, in the fallback group.

The first candidate remains ahead despite zero stock. A better taxonomy match
outweighs the small readiness/featured boosts.

### Fallback behavior

- Fill the requested limit from matching products first.
- If matching products are insufficient, fill remaining slots from the rest of
  the active public catalog, using the same commercial and stable tie-breaks.
- With no overlaps at all, return that deterministic catalog fallback.
- With no eligible catalog products, return the valid empty response.
- No popularity, customer history, saved products, random ordering or tracking
  input. Unrelated catalog items can therefore appear only as explicit fallback.
- Stage 1 performs no embedding lookup, generation, import or remote request.

### Backend implementation sequence

1. After approval, reconcile existing design/tasks/specs with these exact
   decisions. Preserve later semantic tasks as outstanding; do not mark the
   entire change complete after Stage 1.
2. Add `app/services/product_recommendation_service.py` with explicit
   `recommend_products(product_id, locale, limit)` behavior and centralized
   weights/bounds. Keep HTTP concerns in the route.
3. Load source metadata and rank eligible candidates in parameterized Postgres
   SQL using existing indexes and distinct shared-label counts. Rank the whole
   eligible set before `LIMIT`; never take a catalog page and then rerank it.
   Aggregate label counts before joining to avoid duplicate candidate rows.
4. Count candidates before truncation. Fetch/hydrate at most the effective
   limit of product rows, rather than loading galleries for the whole catalog.
5. Reuse existing product normalization, localization, orderability, pricing,
   taxonomy and batch image/video attachment functions. Existing saved-product
   service already imports product-service helpers; use the same narrow pattern
   instead of a cross-cutting response refactor. No `product_service.py` edit is
   expected for Stage 1. SQL orderability must match the current helper exactly;
   test agreement with public detail, especially stock zero.
6. Add the route in `app/routes/products.py`, reusing `ProductListResponse`,
   `ProductResponse`, `Locale`, and the existing not-found envelope. Use a
   synchronous route for synchronous Postgres work so FastAPI runs it in its
   threadpool; do not refactor existing routes.
7. Map expected database/pool unavailability to a local 503 response and log it.
   Do not disguise failures as a legitimate empty catalog.
8. Validate SQL work with a disposable larger catalog and query-plan inspection.
   The result limit bounds hydration, not the cost of scanning candidates; verify
   that distinction. If query cost requires an index/migration, present the
   evidence for approval before adding it.

No Stage 1 migration, new dependency, config entry, worker or cache is planned.

## 4. Stage 1: frontend scope — proposed for the same approval

Use a nested async server component under React `Suspense` with `fallback={null}`.
The parent detail page loads the selected product as it does today and includes
this boundary without awaiting recommendations itself. The nested component
calls the API, catches recommendation-loading failures, and returns `null` for
empty/error results. This retains the design's server-side fetch while allowing
the main content to stream independently.

Do not add recommendations to `generateMetadata`, structured data or the
selected-product payload. Do not await product and recommendations together in
the parent: that would still make main rendering wait. Existing shared fetch
has no request deadline; adding a shared timeout policy is outside Stage 1.
Suspense isolates a slow recommendation fetch from initial main content; a
controlled streaming check must verify that behavior in Next.js.

Proposed visible section: below the main detail/safety/FAQ grid and before social
proof, with the existing width/spacing conventions and `ProductGrid`/`ProductCard`.
Default request is four products. No new card design or loading/error placeholder.

Proposed translations in the existing `products` namespace:

- English: `Suggested for you`.
- Bulgarian: `Предложения за вас`.

Frontend file ownership/scope to approve before edits:

| File | Intended change |
| --- | --- |
| `frontend/lib/api.ts` | Add typed `getProductRecommendations(productId, locale?, limit=4)` with `ProductListResponse`; reuse HTTP wrapper and URL conventions |
| `frontend/lib/mock-api.ts` | Add deterministic active/exclusion/ranking/limit behavior using public-product conversion |
| `frontend/components/products/ProductRecommendations.tsx` (new) | Async section, localized heading, empty/error omission, existing grid/cards |
| `frontend/app/[locale]/products/[id]/page.tsx` | Add only the section's Suspense boundary and placement |
| `frontend/messages/en.json`, `frontend/messages/bg.json` | Add only the heading key in `products`; do not edit legal/GDPR content |
| New focused frontend test files | Section states, API contract/mock parity and streaming integration where needed |
| `frontend/__tests__/app/product-detail.test.tsx` | Only necessary integration/mocking adjustments; retain safety/SEO assertions |

Reuse `frontend/lib/types.ts` unchanged because both required interfaces already
exist. No change expected in `api-client.ts`, `ProductCard`, `ProductGrid`,
tracking helpers, consent context, motion primitives or cart context.

Mock behavior must follow the agreed recommendation contract, including
unknown/inactive sources, distinct slug overlap, zero stock, limit clamp and
stable ties. Do not reuse `getProducts` by filtering one already-paginated page.
Do not expand this into an unrelated mock localization rewrite.

## 5. Stage 2: semantic matching — held for separate decisions

This stage is described to keep the original change coherent. It must not
begin with Stage 1 approval. No model downloads, paid API calls, dependencies,
extensions, migrations or production backfills have been performed.

### Provider/model and operational cost decision

| Option | Benefits | Costs/unknowns requiring confirmation |
| --- | --- | --- |
| Local multilingual MiniLM, e.g. `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` | Symmetric product-text comparisons; no per-call API charge | New sentence-transformers/ML runtime, model download, CPU/RAM, exact revision and Bulgarian quality need validation |
| Local multilingual E5, e.g. `intfloat/multilingual-e5-small` | Supports product matching and future query search | Same runtime/download cost; document/query prefixes and truncation policy must be pinned and tested |
| Hosted multilingual provider | Moves inference load off the store | Explicit provider/model, dimensions, credentials, text transfer, token price and budget required; no live paid calls in tests |

Prefer evaluating local multilingual options before choosing a hosted service,
consistent with the repository's zero-budget direction. This is a recommendation,
not a model selection. Neither local option has been benchmarked here.

Before dependency approval, provide exact model revision/license, estimated
download/disk footprint, measured CPU and peak RAM on the intended maintenance
host, backfill duration on a representative disposable catalog, and where the
job runs. Zero API fees does not mean zero operational resource cost.
For a hosted option, verify current pricing then calculate initial backfill and
monthly refresh cost from measured source-token counts and a user-approved cap.
Never call a paid provider to obtain test data.

### Postgres storage and pgvector decision

Proposed portable baseline, subject to approval:

- A dedicated `product_embeddings` table with product FK, model identity, pinned
  model revision, preprocessing version, dimensions, source hash, vector payload,
  created/refreshed timestamps and unique product/model/preprocessing identity.
- JSONB vector payload with application-side cosine for a small catalog; keep
  vector validation at the persistence boundary.
- No unconditional `CREATE EXTENSION vector` in the baseline migration.
- Optional pgvector path only after confirming deployment extension availability,
  privileges, dimensions/index strategy and catalog-size justification. Use a
  deliberate later migration; avoid environment-dependent schemas under the same
  Alembic revision.
- No external vector database.

Alternative: require pgvector everywhere and store/query native vectors. It
improves indexed search at larger scale but increases provisioning requirements
for development/tests/deployment. Settle this before a schema change.

Storage illustration only: 1,000 vectors of 384 float32 values contain
1,536,000 bytes of raw numeric data. Actual JSONB/table/index/storage overhead
is higher and depends on representation. Dimensions and measured storage are
part of the model/storage decision, not established requirements.

### Input hashing and refresh design

1. Build canonical source text from both localized names/descriptions, managed
   taxonomy and sorted distinct labels, plus materials. Define Unicode/whitespace
   normalization, missing-field handling, field boundaries and truncation.
   Keep safety/legal text, price, stock, timestamps and user data out of the input.
2. If localized taxonomy names are included, include them in the canonical source
   and recompute hashes after taxonomy renames. Decide this explicitly rather
   than hashing only slugs while silently feeding names to the model.
3. SHA-256 the exact source text. Include preprocessing/prefix/model revisions in
   embedding identity; compare hashes before using stored embeddings.
4. Refresh by batch, upserting one current embedding per identity; unchanged
   hashes skip inference. Recheck current source before persisting generated data
   so a concurrent product edit cannot label an old vector as current.
5. Expose a repeatable maintenance CLI with product-ID selection, batch size,
   dry run, stale-only default, and explicit force/model options. Failed batches
   must be visible and resumable; do not overwrite valid records with bad vectors.
6. Start with manual refresh/backfill after catalog edits. Automatic create/update/
   import hooks or a scheduler are a later operational decision; never run
   inference synchronously inside product writes, requests or application startup.
7. Backfill only disposable test data during implementation verification. A real
   catalog backfill is a separately reviewed operation and is not authorized here.

### Compatibility, hybrid scoring and failure isolation

- Compare only equal model/revision, preprocessing identity, vector dimensions
  and current source hashes. Validate finite nonzero vectors.
- Missing, stale, mismatched, malformed and unavailable embeddings contribute
  zero; rule-only behavior remains usable.
- Proposed later semantic contribution: `5 * max(0, cosine_similarity)`, clamped
  to [0,5], added to rule score within the existing related/fallback ordering.
  This is a discussion starting point, not an approved weight. Evaluate coverage
  bias: candidates with refreshed vectors should not get an unexplained large
  advantage over those awaiting backfill.
- Generation/provider code belongs in a separate maintenance module. The online
  route must not import a heavyweight embedding library or call a provider.
- A failed embedding SQL query can abort a Postgres transaction. Isolate the
  optional read with a savepoint or separate completed connection scope and
  roll back before using rule fallback. Merely catching an exception is insufficient.
- Compute semantic rank before the final limit. Reranking only the Stage 1 top
  four would miss eligible semantic candidates. Choose full lightweight-candidate
  scoring for a small catalog or a validated vector shortlist strategy after
  catalog size and performance are known.
- Keep eligibility authoritative in every semantic query and hydrate only the
  final bounded results. Leave existing full-text search unchanged.

## 6. Meaningful verification plan

### Test data and fixture safety

- Use the existing Postgres template/worker database fixtures. The root harness
  creates derived template/worker databases and cleans volatile rows between
  tests; it is not an in-memory SQLite harness.
- Before executing database tests, pin a disposable local test base database
  explicitly and verify the target host/database without printing credentials.
  Do not let an ambient production `DATABASE_URL` select the maintenance server.
- Root `conftest.py` and real-app fixture edits are unrelated work: use them
  without rewriting them. The dynamic volatile-table list should already pick
  up a later embeddings table; verify rather than adding shared fixture edits.
- Prefer test-owned taxonomy terms. If a test mutates seed taxonomy, restore it
  locally; some structural seed tables are intentionally excluded from cleanup.
- No application server/catalog needs to be seeded during this planning review.

### Backend service/API tests

New files: `tests/test_product_recommendation_service.py` and
`tests/test_product_recommendation_routes.py`.

| Behavior | Evidence the test must establish |
| --- | --- |
| Public filtering | Selected/inactive products absent; each result is detail-viewable; retired terms/missing images do not invent exclusions |
| Orderability | Active stock-zero candidate remains present with `can_order=true`, `available_now=false`, `crafted_later`; fields agree with detail API |
| Ranking | Adversarial catalog verifies taxonomy priority, capped distinct labels, small commercial boosts and the concrete stock-zero example |
| Missing metadata | Null categories do not match; reordered/duplicate input labels do not alter overlap |
| Fallback | Partial matches precede unrelated fill; no matches still return a stable public catalog fallback |
| Stable ties | Identical timestamps/scores use ID; insertion order/repeat calls/locale do not change recommended ID order |
| Full candidate ranking | Best match outside the first ordinary catalog page still ranks first |
| Limits | Default 4; 1 and 12 accepted; above 12 clamped; zero/negative/noninteger rejected; service bounds also exercised |
| Unknown/inactive source | Exact existing 404 status and error envelope |
| Empty catalog | Valid list metadata, zero total, no products |
| Response parity | Full existing product model, locale fallback, pricing and public media; selected-product detail payload unchanged |
| Availability failure | Fake DB/pool error produces proposed 503; no false successful empty result |
| Optional systems off | Stage 1 needs no embeddings/provider or analytics state |

These tests assert domain outcomes, not a copy of the ranking SQL.

Stage 2 adds focused hash, vector-validation, persistence/upsert, concurrent-edit,
compatible-model, stale/missing/table-unavailable, provider-failure, and cosine
tests using tiny known vectors and injected fake providers. Explicitly test that
Postgres optional-read failure rolls back before rule fallback.

### Frontend tests, limited to changed behavior

- Visible section, existing cards and localized heading for en/bg.
- Empty results and rejected API call omit the entire section.
- Main product and cart/safety content remain present when recommendations fail.
- A controlled deferred recommendation promise proves main product markup is
  available before recommendations resolve. Use an actual Next.js streaming
  integration check, because directly awaiting an async section in RTL cannot
  prove streamed parent behavior.
- Cards retain localized detail navigation; use real existing card/navigation
  behavior where practical rather than asserting a link created only by a mock.
- Typed facade passes encoded ID, locale and limit; mock obeys the same filtering,
  ordering and bound contract. No unrelated component tests.

### Checks after implementation approval

1. Focused new backend tests plus existing product service/routes/search/taxonomy
   tests, using a pinned disposable Postgres test target.
2. Relevant existing crafted-later tests and new recommendation orderability tests.
3. Focused frontend section/API/mock/detail tests; frontend lint/typecheck for
   touched files and streaming check against a disposable local backend.
4. Python lint/format checks for touched files only.
5. OpenSpec strict validation and task reconciliation for the existing change.
6. Inspect final diff/status and update this review with accepted decisions,
   exact results, unresolved issues and remaining semantic tasks.

No application tests were run during planning. Read-only OpenSpec discovery
reported 0/29 tasks completed; the local Alembic script-head check passed.
`openspec validate add-product-recommendations-engine --strict` passed, as did
`git diff --check`. Final status showed this new review plus unrelated existing
and concurrent changes; no frontend modification was present.
Live database state, provider quality/cost and deployed pgvector support have
not been inspected or asserted.

## 7. Remaining work and decision log

| Item | Status |
| --- | --- |
| Read existing proposal/design/specs/tasks and actual code | Complete |
| Inspect schema, public models, API/mock/card/detail integration and test harness | Complete |
| Record detailed plan in this review | Complete |
| User approves/adjusts Stage 1 weights, fallback, endpoint and frontend scope | Pending; next decision |
| Reconcile existing OpenSpec artifacts with accepted choices | Pending approval |
| Implement and verify rules/API/frontend | Pending approval |
| Select embedding provider/model and approve measured resource/cost plan | Separate later decision |
| Approve storage/pgvector and refresh operation | Separate later decision |
| Implement semantic matching and fake-provider tests | Deferred until those approvals |
| Any production backfill/deployment | Outside current authorization |

Keep the full change open until its required semantic work is completed or its
scope is explicitly revised by the user.

## 8. Implementation update (2026-12-03)

The user approved the plan and requested all implementation. They additionally
accepted pgvector provided it does not require a paid service. Stage 1 is now
implemented; the initial planning sections above are preserved as the decision
record, and this section supersedes their pending Stage 1 status.

Implemented:

- New product recommendation service with approved weights, complete-catalog
  SQL ranking, matching/fallback groups, stable ties, limit bounds and batched
  existing public-product hydration. Zero-stock products remain orderable.
- Public endpoint using the existing list/product models, 404/422 conventions
  and local 503 handling for expected database/pool unavailability.
- Typed frontend facade/mock helper, both localized headings, and the existing
  cards/grid inside an independent server-component Suspense boundary.
- Model-independent bilingual canonical input, source hashing, revision/hash
  compatibility checks, finite nonzero vector validation and cosine helpers.
  These helpers do not import an embedding library or require a new table.
- Existing OpenSpec design/tasks updated. Progress: 23/29 tasks checked.

Validation results:

| Check | Result |
| --- | --- |
| New backend recommendation service/API tests | 23 passed |
| Existing product service/routes/taxonomy tests (includes search behavior) | 87 passed |
| Focused crafted-later/cart/order cases | 5 passed |
| Model-independent source/hash/vector tests | 17 passed |
| New frontend section/API/mock tests and detail tests | 9 passed |
| Initial frontend API/mock suites | 22 passed; all initially failing detail cases passed after adding missing request-scope mocks |
| Real Next.js/FastAPI streaming check | 1 passed: main h1 streamed while recommendations were pending for five seconds; en/bg headings and real localized card links present; empty/503 section omitted with main content intact |
| Frontend TypeScript and touched-file ESLint | Passed |
| Touched Python Ruff and diff whitespace checks | Passed |
| Existing OpenSpec strict validation | Passed |
| Disposable 5,000-row candidate query | 4,999 candidates ranked; 4 rows returned; 11.27 ms load, 7.533 ms EXPLAIN ANALYZE execution on this machine |

The recommendation database is a newly created local postgres:16-alpine test
container, with a dedicated test role/base database and worker clones. No
production database was accessed or seeded. Performance rows were rolled back.
The opt-in integration test launches temporary FastAPI/Next.js processes against
the worker DB; external analytics/courier/email integrations are disabled.
The Next.js-generated type-reference change was restored. No R2/GDPR code or
shared fixture implementation was edited by this task. Concurrent unrelated
edits continued during work and were left intact.

Reproduce the streaming check against an explicitly disposable local test URL:

    RUN_RECOMMENDATION_STREAMING_TEST=1 DATABASE_URL=<disposable-local-test-url> .venv/bin/pytest -n 0 tests/realapp/test_product_recommendation_streaming.py

### Concrete remaining model decision

The earlier semantic-setup question remains unanswered as to the model. The
pgvector answer confirms its acceptability, not an exact embedding provider/model.
The original instruction explicitly requires confirming provider/model and
operational cost before adding embedding dependencies or schema changes.

Recommended concrete selection:

- Local sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2.
- Pinned upstream revision: e8f8c211226b894fcb81acc59f3b34ba3efd5f42.
- Live Hugging Face metadata verified Apache-2.0 and a 470,641,600-byte
  model.safetensors file (approximately 449 MiB), plus tokenizer/config files.
- No paid API/inference service; the optional ML runtime adds further disk/RAM
  use. CPU, peak RAM and backfill duration have not yet been benchmarked.
- Portable JSONB baseline; optional free pgvector cosine support. No hosted
  vector database or mandatory extension is required for recommendations.

Only free model metadata was retrieved. No model was downloaded, no embedding
dependency installed, no schema added, and no paid provider called.

Remaining tasks after model confirmation: embedding migration at the then-current
Alembic head, fake-provider-tested repeatable refresh/backfill, optional pgvector
comparison, full-candidate hybrid scoring and robust rule-only fallback, operational
instructions and final integration verification. Do not mark the change complete
or archive it while these tasks remain.

## 9. Final implementation and operating notes (2026-12-03)

Both stages are implemented. The user's "approving all" instruction and
acceptance of free pgvector support cover the recommended free local MiniLM
baseline. The pending-model status in section 8 is superseded by this decision.
No paid provider is used. The change is not deployed or archived automatically.

### Completed semantic work

- Portable Alembic migration 20261203_0009 follows the existing GDPR head
  20261203_0008 without changing that migration. JSONB storage has a product FK,
  model/revision/preprocessing identity, dimension/array checks, source hash and
  timestamps. No mandatory extension is created by the migration.
- Local MiniLM is pinned to the revision recorded above. Optional dependencies
  are under the embeddings extra; they were installed locally with uv. The
  inference provider is loaded lazily only when a refresh actually needs vectors.
- Refresh/backfill supports selected products, batches 1–128, dry run, force,
  unchanged skipping, invalid-vector repair and source recheck under a product
  row lock before writing. Failed generation preserves existing records. Changes
  during inference are reported instead of persisting an old vector as current.
- Online matching compares only current hashes and compatible model/revision,
  preprocessing and dimensions. Cosine contributes zero to five points within
  existing matching/fallback groups. It ranks all eligible lightweight candidates
  before the final limit and hydrates only that final list.
- Optional embedding reads are protected by savepoints. Missing tables/data,
  stale records, malformed vectors and incompatible identities do not break rules.
  A missing/failing pgvector extension falls back to Python cosine.
- pgvector compares the same portable JSONB payload through native SQL casts.
  This is a small-catalog scan, not indexed nearest-neighbor search. No extension,
  index or vector service was installed in the regular development/production DB.
  Native SQL was verified in a second disposable pgvector/Postgres container;
  its test explicitly forbids Python fallback so a false native pass is impossible.

### Measured local cost and validation

- Model: 384 normalized dimensions; documented input truncation at 128 tokens.
  Source hashing covers the complete canonical text even when inference truncates.
  Very long bilingual descriptions can lose content beyond that model limit.
- Model cache occupies approximately 463 MiB on disk. Initial download, runtime
  load and first encoding took 135.8 seconds on this machine.
- With two CPU threads, a warm batch of 32 short bilingual source documents took
  0.358 seconds. Peak process RSS was 749.8 MiB. These are measured examples,
  not guarantees for another host, catalog or text length. The optional runtime
  consumes additional installed disk space. Run maintenance where this RAM/CPU
  capacity is available; no inference runs in web requests or product writes.
- The real CLI refreshed three disposable products using cached local model
  files with HF_HUB_OFFLINE enabled. Its second run refreshed zero and reported
  all three unchanged, without loading the model. No paid service was contacted.
- Final backend run: 144 passed, including recommendation service/API, source/hash,
  refresh/persistence, hybrid ordering, actual pgvector, and existing product
  service/routes/search/taxonomy behavior. Focused crafted-later checks: 5 passed.
- Frontend section/API/mock/detail tests and TypeScript/ESLint passed. Real
  Next.js/FastAPI streaming check passed again with compatible fake embeddings
  enabled, including en/bg real card links and empty/error omission.
- Remaining final checks are recorded at handoff. No production data or regular
  application containers were modified. All disposable test containers/processes
  are cleaned up after verification; the downloaded local model cache is retained.

### Maintenance and activation

1. Install the optional extra on the maintenance host:

       uv pip install --python .venv/bin/python -e '.[embeddings]'

2. Apply the migration through the usual release path with an explicit target:

       DATABASE_URL='<target-url>' MIGRATION_DATABASE_URL='<target-url>' .venv/bin/alembic upgrade head

3. Preview a refresh. The database URL is required; the CLI does not choose an
   ambient production database. Dry run never imports/loads the model:

       .venv/bin/python scripts/refresh_product_embeddings.py --database-url '<target-url>' --dry-run

4. Generate only missing/stale embeddings, choosing a persistent model cache:

       HF_HOME='<model-cache-directory>' OMP_NUM_THREADS=2 .venv/bin/python scripts/refresh_product_embeddings.py --database-url '<target-url>' --batch-size 32

   Add repeated --product-id options to restrict the job. Add --force for deliberate
   regeneration. Model overrides require both --model and --revision. A failed
   generation or concurrent edit yields a nonzero exit status and visible counters;
   rerunning skips already-current records and retries remaining work. Once the
   cache is present, HF_HUB_OFFLINE=1 supports an entirely offline refresh.

5. Enable stored-vector scoring in application settings:

       PRODUCT_SEMANTIC_ENABLED=true
       PRODUCT_SIMILARITY_BACKEND=auto

   The default semantic flag is false: rules work without any maintenance runtime.
   Backend choices are auto, python and pgvector. pgvector itself is free; an
   operator may provision the extension on a supported Postgres deployment with
   CREATE EXTENSION vector. Its absence does not block migration or matching.
   No production activation/extension operation was performed in this task.

After catalog create/update/import, rerun the CLI manually. Names/descriptions in
either locale, taxonomy slugs, label membership and materials participate in source
hashes. Prices, stock, timestamps and taxonomy display-name edits do not. Until a
stale vector is refreshed, that product receives rule-only scoring. Future search
can reuse this model/revision/vector identity; existing full-text search is unchanged.

To disable semantic scoring, set PRODUCT_SEMANTIC_ENABLED=false. To remove the
feature visually, remove its independent detail-page section. Neither action
requires deleting catalog data. A migration downgrade drops only the new embedding
table and must be handled as an explicitly reviewed rollback operation.

### Handoff checks and commit scope

OpenSpec strict validation passed with 29/29 tasks complete. Final focused
persistence/native-vector rerun: 17 passed. Ruff and whitespace checks passed;
focused mypy reported no issues in all three new service/provider modules.
Frontend-generated type-reference changes were restored.

The user requested a commit with --no-verify. Only recommendation implementation,
tests, review and the existing recommendation OpenSpec change belong in it.
Unrelated R2/GDPR work remains separate. Important actual prerequisite:
20261203_0009 depends on the separate 20261203_0008 GDPR migration currently
present in the shared checkout; that prerequisite must also be committed/included
when assembling a fresh checkout or deploying this migration. A concurrent R2
migration 20261203_0010 appeared during handoff and is outside this commit.
No unrelated migration was modified or staged by this task.
