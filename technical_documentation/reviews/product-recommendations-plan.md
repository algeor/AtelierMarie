# Product recommendations: implementation, operations, and validation

Updated: 2026-12-03. Implementation commit: `f098470`.

**Both stages are implemented; the OpenSpec change has 29/29 completed tasks.**
This reference explains the code that serves **Suggested for you**, its data and
transaction boundaries, how to refresh embeddings, and what the verification
actually established. The original plan and implementation timeline are retained
in the collapsed appendix.

## Navigation

- [Scope and current state](#scope-and-current-state)
- [Architecture and component ownership](#architecture-and-component-ownership)
- [Public API contract](#public-api-contract)
- [Rules and worked ranking examples](#rules-and-worked-ranking-examples)
- [Candidate query and public hydration](#candidate-query-and-public-hydration)
- [Embedding model and source identity](#embedding-model-and-source-identity)
- [Compatibility and semantic scoring](#compatibility-and-semantic-scoring)
- [Postgres storage and optional pgvector](#postgres-storage-and-optional-pgvector)
- [Refresh lifecycle and transaction boundaries](#refresh-lifecycle-and-transaction-boundaries)
- [CLI options, counters, and exit status](#cli-options-counters-and-exit-status)
- [Frontend rendering and mock behavior](#frontend-rendering-and-mock-behavior)
- [Failure handling and diagnosis](#failure-handling-and-diagnosis)
- [Activation and maintenance runbook](#activation-and-maintenance-runbook)
- [Tests, measurements, and evidence limits](#tests-measurements-and-evidence-limits)
- [Known limitations and follow-up decisions](#known-limitations-and-follow-up-decisions)

## Scope and current state

The feature recommends **products related to the selected product**. Its inputs
are catalog metadata and optional stored text embeddings. It does not rank from
user IDs, session history, purchases, saved products, views, or tracking events.
Public requests can still use the application's existing session middleware;
that session is not a recommendation signal.

| Capability | Implemented behavior |
| --- | --- |
| Rules | Always available; active candidates, taxonomy affinity, commercial boosts, stable ordering |
| Semantic matching | Optional stored-vector contribution; disabled by default in application settings |
| Embedding generation | Explicit local maintenance CLI; never performed during a product request or product write |
| Vector persistence | Postgres JSONB with identity and source-hash metadata |
| pgvector | Optional native SQL cosine over the same JSONB payload; Python fallback |
| Storefront | Existing cards/grid in an independent server-component Suspense boundary |
| Missing or failed recommendations | No suggested heading, cards, or loading/error placeholder; selected product remains independent |
| Existing search | Existing Postgres full-text search remains unchanged |
| Deployment | This work did not activate semantics, run a production backfill, or change production infrastructure |

The embedding migration is `20261203_0009` and depends on
`20261203_0008`. The GDPR prerequisite is now committed locally in `1e031a7`;
the earlier appendix note about it being uncommitted is historical. The feature
commit alone still names that prerequisite, so a release must include both.
A concurrent R2 migration, `20261203_0010`, is outside this feature. Migration
head and database state must be checked against the actual release checkout.

This documentation update checked the current implementation files and local
commit history. It did not re-run the model download, application tests, or
benchmarks. Measurements below are the recorded implementation-session results.
Remote and deployed migration state were not inspected for this documentation edit.

## Architecture and component ownership

The online path performs catalog reads and, when enabled, reads stored vectors.
The maintenance path owns the optional ML runtime and inference.

```mermaid
flowchart LR
    Shopper[Product detail page] --> Main[Selected product content]
    Shopper --> Boundary[Independent Suspense boundary]
    Boundary --> Helper[Typed recommendation API helper]
    Helper --> Route[Public recommendation route]
    Route --> Rules[Catalog filtering and rule ranking]
    Rules --> Catalog[(Postgres catalog)]
    Rules --> Optional[Optional compatible-vector scoring]
    Optional --> Stored[(Postgres JSONB embeddings)]
    Optional --> Python[Python cosine]
    Optional --> Vector[Optional pgvector cosine]
    Rules --> Hydrate[Existing public product hydration]
    Hydrate --> Cards[Existing ProductGrid and ProductCard]
    CLI[Manual refresh CLI] --> Provider[Local MiniLM inference on CPU]
    CLI --> Catalog
    Provider --> CLI
    CLI --> Stored
```

There is no call from the route to the inference provider. Catalog creation,
updates, CSV import, application startup, and checkout do not invoke this model.

| File | Responsibility | Important entry point |
| --- | --- | --- |
| [product_recommendation_service.py](../../app/services/product_recommendation_service.py) | Bounds, candidate SQL, hybrid ordering, final public hydration | `recommend_products` |
| [product_embedding_service.py](../../app/services/product_embedding_service.py) | Canonical text, hashing, vector validation, refresh, compatibility and cosine | `refresh_embeddings` / `semantic_scores` |
| [product_embedding_provider.py](../../app/services/product_embedding_provider.py) | Lazy optional local inference | `LocalEmbeddingProvider.embed` |
| [products.py route](../../app/routes/products.py) | Query validation, public response model, 404/503 translation | `get_product_recommendations` |
| [products.py models](../../app/models/products.py) | Existing public product and list contracts | `ProductResponse` / `ProductListResponse` |
| [embedding migration](../../alembic/versions/20261203_0009_product_embeddings.py) | Portable table, constraints and indexes | `upgrade` / `downgrade` |
| [refresh CLI](../../scripts/refresh_product_embeddings.py) | Explicit target, options, provider creation, JSON counters and exit status | `main` |
| [frontend facade](../../frontend/lib/api.ts) | Typed request and real/mock selection | `getProductRecommendations` |
| [mock API](../../frontend/lib/mock-api.ts) | Deterministic rule-only catalog behavior | `getProductRecommendations` |
| [section component](../../frontend/components/products/ProductRecommendations.tsx) | Localized heading, existing cards, empty/failure omission | `ProductRecommendations` |
| [detail page](../../frontend/app/[locale]/products/[id]/page.tsx) | Parent integration without awaiting suggestions | `Suspense fallback={null}` |

Public hydration deliberately reuses existing product-service normalization,
localization and orderability helpers, taxonomy resolution, pricing annotation,
and batch image/video attachment. It does not add an alternate product-card
schema or alter media storage implementations.

The route is a synchronous `def` endpoint. FastAPI executes its synchronous
Postgres work in the application's threadpool rather than blocking the async
request loop. Pool and threadpool sizing remain the existing application settings.

## Public API contract

```http
GET /v1/products/{product_id}/recommendations?locale=en&limit=4
```

| Input | Behavior |
| --- | --- |
| `product_id` | Selected active public product ID; required in the path |
| `locale` omitted | `en` |
| `locale=en` or `locale=bg` | Localize returned public fields; recommendation IDs/order remain locale-independent |
| Unsupported locale | Existing HTTP 422 validation envelope |
| `limit` omitted | 4 |
| `limit=1` through `limit=12` | Return at most the requested number |
| Positive limit above 12 | Clamp to 12; report `limit: 12` |
| Zero, negative, fractional values such as `1.5`, or nonnumeric values | HTTP 422 validation feedback |
| Direct service call with invalid bounds | `normalize_limit` raises `ValueError`; boolean values are explicitly rejected |

### Response and count semantics

The endpoint reuses `ProductListResponse`:

- `products`: complete existing `ProductResponse` entries.
- `total`: every eligible candidate before truncation, including catalog fallback.
- `page`: always 1; this endpoint has no page parameter.
- `limit`: the effective bounded limit, even when fewer candidates exist.

`total > limit` describes available candidates. It does not imply that a second
recommendation page can be requested. Products are not repeated to fill a limit.

Illustrative response to `?locale=bg&limit=1`, with three eligible candidates:

```json
{
  "products": [
    {
      "id": "lavender-soy-candle",
      "name": "Лавандулова свещ",
      "description": "Нежен лавандулов аромат.",
      "safety_warnings": null,
      "care_instructions": null,
      "materials": "Соев восък",
      "days_to_craft": 3,
      "price_cents": 2500,
      "effective_price_cents": 2250,
      "discount_percent": 10,
      "discount_active": true,
      "category": "medium",
      "category_name": "Средни",
      "product_type": "candles",
      "product_type_name": "Свещи",
      "labels": [{"slug": "floral", "name": "Цветен"}],
      "images": [],
      "video": null,
      "primary_image_url": null,
      "primary_thumbnail_url": null,
      "stock": 0,
      "can_order": true,
      "available_now": false,
      "availability_status": "crafted_later",
      "ships_when_complete": true,
      "is_active": true,
      "is_featured": false,
      "created_at": "2026-12-03 10:00:00",
      "updated_at": "2026-12-03 10:00:00"
    }
  ],
  "total": 3,
  "page": 1,
  "limit": 1
}
```

This example describes the contract; it is not a production catalog receipt.
Raw bilingual fields, source hashes, vectors, rule scores and ranking aliases
are not part of the public response. Prices remain integer cents and use existing
pricing rules. The materials field is the existing single catalog field; this
feature does not introduce a new materials translation model.

An empty catalog is a successful result:

```json
{"products": [], "total": 0, "page": 1, "limit": 4}
```

An unknown or inactive source uses the same public-detail 404:

```json
{"error": {"code": "NOT_FOUND", "message": "Product not found", "details": null}}
```

Expected database/pool unavailability returns HTTP 503:

```json
{"error": {"code": "SERVICE_UNAVAILABLE", "message": "Recommendations unavailable", "details": null}}
```

The route catches `OperationalError`, `InterfaceError` and `PoolTimeout` for that
503. Unexpected implementation errors use the existing generic 500 handler.
Failures are not disguised as a successful empty catalog. The selected-product
endpoint remains a separate request and retains its existing response shape.

## Rules and worked ranking examples

### Eligibility precedes scoring

The selected product must exist with `is_active = 1`. Candidate rows must also
be active and have an ID different from the source.

Public detail currently has no additional publication, image, stock or active-taxonomy
requirement. Recommendations therefore do not invent these requirements. Missing
media and retired referenced taxonomy terms do not exclude an otherwise active
product. Existing public taxonomy resolution can display retired terms or fall
back to a raw slug.

Matching uses `product_type_slug`, `category_slug` and label slugs. The old
free-text `products.category` column and localized display names do not influence
rule affinity. Two missing or empty categories do not count as a match.

### Formula

Let `T` mean same nonempty type, `C` same nonempty category, `L` the count of
shared distinct labels, `O` orderable, `N` available now, and `F` featured:

```text
rule_score = 50*T + 20*C + 6*min(L,3) + 4*O + 2*N + F
related    = T or C or L > 0
hybrid     = rule_score + 5*max(0,min(1,cosine))
```

The semantic term is zero without a valid compatible pair. Maximum rule score
is 95; maximum hybrid score is 100.

| Signal | Points | Interpretation and trade-off |
| --- | ---: | --- |
| Same type | 50 | Strongest affinity. Under current active/orderable rules, a same-type candidate stays ahead of a different-type candidate even at that candidate's maximum other boosts |
| Same category | 20 | Managed category/tier affinity; categories are not interpreted as arbitrary free text |
| Shared labels | 6 each, cap 18 | Adds thematic affinity without unlimited advantage from many labels |
| Orderable | 4 | Crafted-later and available-now products receive the same orderability boost |
| Available now | 2 | Small readiness preference; stock quantity beyond zero/nonzero is not rewarded |
| Featured | 1 | Small merchandising preference |
| Compatible cosine | 0–5 | Can reorder close rule scores; does not cross the related/fallback boundary |

These weights are deterministic policy choices approved for this implementation,
not weights learned from sales or validated by an A/B experiment.

### Crafted-later behavior

The authoritative helper currently sets:

```text
can_order           = is_active
available_now       = stock > 0
availability_status = "in_stock" if stock > 0 else "crafted_later"
ships_when_complete = true
```

Consequently every eligible active candidate receives the constant +4
orderability boost. Zero stock removes only the +2 available-now boost. It does
not make the product unavailable to order or remove it from recommendations.

If orderability rules change later, the SQL boost and public helper must be
updated together. Their agreement is covered by tests comparing a crafted-later
recommendation to the same product's public-detail payload.

### Rule-only example

For a candle source:

| Candidate | Type | Category | Shared labels | Stock/featured | Calculation | Score |
| --- | --- | --- | ---: | --- | --- | ---: |
| A: crafted later | Same | Same | 2 | Zero stock, not featured | 50 + 20 + 12 + 4 | 86 |
| B: available now | Same | Same | 1 | In stock, featured | 50 + 20 + 6 + 4 + 2 + 1 | 83 |
| C: different type | Different | Same | 3 | In stock, featured | 20 + 18 + 4 + 2 + 1 | 45 |
| D: catalog fallback | Different | Different | 0 | In stock, featured | 4 + 2 + 1 | 7 |

A remains ahead of B despite stock zero. A fourth shared label provides no
additional rule points, although labels remain part of the embedding source.

### Semantic example

A candidate with rule score 83 and cosine 0.9 gets `83 + 4.5 = 87.5`. It can
therefore move ahead of a rule-86 candidate with no usable embedding. This is
the intended bounded semantic adjustment; partial embedding coverage can still
change close comparisons.

The related/fallback boundary is stronger than the numeric score. A label-only
crafted-later match can score 10, while an unrelated available/featured candidate
can score `7 + 5 = 12`. The match still comes first because `related` is sorted
before the numeric score.

### Final ordering and fallback

1. Any type/category/label overlap before no-overlap catalog fallback.
2. Rule score, or hybrid score when compatible semantics contributes, descending.
3. Creation time descending.
4. Product ID ascending.

Creation time is a tie-break; there is no time-decaying freshness score.
`updated_at`, price, discount amount, randomness and request locale are not tie-breaks.

If related candidates are insufficient, the remaining slots come from eligible
no-overlap products in that same deterministic ordering. If no products overlap,
this is a catalog fallback. If no eligible candidates exist, the result is empty.
It is not a popularity list or a guarantee that every fallback product is similar.

## Candidate query and public hydration

[`_load_candidates`](../../app/services/product_recommendation_service.py#L38)
performs these SQL stages:

1. **`shared_labels` CTE:** join the source's assignments to candidate assignments
   by slug, then count distinct shared slugs per product. Aggregation happens
   before candidate rows are joined, so label joins cannot duplicate products.
2. **`signals` CTE:** load active products except the source, calculate same-type
   and same-category booleans with null handling, attach shared-label counts.
3. **`ranked` CTE:** calculate the affinity group and centralized weighted rule score.
4. **Final select:** compute `COUNT(*) OVER ()` before truncation; order by related
   group, rule score, creation time and ID with `COLLATE "C"`.
5. **Limit:** bind the effective limit for rules-only requests, or SQL `NULL` when
   semantics needs the complete eligible set. PostgreSQL `LIMIT NULL` means no
   candidate truncation at that stage.

Request values and weights are bound parameters. The service does not fetch one
ordinary product-list page and then rerank it; that would miss older/better
matches outside the page.

[`recommend_products`](../../app/services/product_recommendation_service.py#L96)
loads raw source metadata without hydrating the source's media. With semantics
enabled it computes compatible scores over all eligible rows, sorts again, and
then takes the final limit. Stable Python sorts establish ID, creation time,
and then group/score precedence in that order.

Only the final selected rows go through public hydration:

- Normalize database timestamp values through the existing product helper.
- Resolve requested locale with existing fallback to the other language.
- Resolve type/category names and label references in batches.
- Apply existing effective-price/discount annotation and orderability fields.
- Remove temporary ranking aliases.
- Attach existing product image and public video fields in batches.
- Validate/serialize with the existing public Pydantic models at the route.

The public limit bounds expensive gallery hydration and output size. It does
**not** bound the number of catalog rows considered. Rules require a catalog
query; semantic mode additionally loads compatible stored vector payloads and
hashes current source text. This distinction matters when assessing scale.

## Embedding model and source identity

### Selected provider

| Property | Value |
| --- | --- |
| Provider | Local `sentence-transformers` runtime |
| Model | `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` |
| Pinned revision | `e8f8c211226b894fcb81acc59f3b34ba3efd5f42` |
| License verified during implementation | Apache-2.0 |
| Output | 384-dimensional normalized numeric vectors |
| Execution device | CPU; explicitly selected by the provider |
| Model input limit | 128 tokens; no separate per-language token allocation |
| Generation | Lazy model load, one provider instance reused for refresh batches |
| Paid inference calls | None |

The optional extra is `sentence-transformers>=5.0,<6`. Pinning the model revision
prevents a mutable model name from silently changing weights. The runtime extra
is a version range rather than a full inference-environment lockfile.

The provider passes canonical source strings to `encode` with
`normalize_embeddings=True`, `convert_to_numpy=True` and progress display disabled,
then converts each vector to a normal Python float list. It is imported by the
maintenance CLI; the online scoring service does not import it or Torch.

### Canonical source text

[`build_source_text`](../../app/services/product_embedding_service.py#L34) includes:

| Input | Why it participates |
| --- | --- |
| `name_en`, `name_bg` | Available localized identity/content |
| `description_en`, `description_bg` | Product description meaning in both supported locales |
| `product_type_slug` | Stable managed type identity |
| `category_slug` | Stable managed category identity |
| `materials` | Existing material description |
| Distinct sorted label slugs | Stable thematic metadata independent of assignment order |

Each text value is Unicode NFC-normalized, whitespace is collapsed, and missing
values become empty strings. Label slugs are normalized, deduplicated and sorted.
The dictionary is serialized with sorted JSON keys, UTF-8 characters preserved,
and compact separators. Thus equivalent Unicode spelling, repeated whitespace,
label order and duplicate labels do not generate different source identities.

Illustrative canonical source:

```json
{"category_slug":"medium","description_bg":"Нежен аромат","description_en":"Soft scent","labels":["floral","gift"],"materials":"Soy wax","name_bg":"Свещ","name_en":"Café Candle","product_type_slug":"candles"}
```

`source_text_hash` is SHA-256 over the exact canonical string's UTF-8 bytes.
`PREPROCESSING_VERSION` is `product-text-v1`. Model name, pinned revision and
preprocessing version are stored separately and checked alongside the hash.

### What makes a vector stale

| Change | Hash/current-vector effect |
| --- | --- |
| Name or description in either locale | New canonical source; refresh needed |
| Type/category slug, label membership or materials | New canonical source; refresh needed |
| Label ordering/duplicates only, equivalent NFC/whitespace | Canonical source unchanged |
| Price, stock, featured state, timestamps | Not embedding inputs; no text refresh needed |
| Taxonomy display-name rename with unchanged slug | Not an embedding input; no text refresh needed |
| Model/revision/preprocessing identity change | Existing identity cannot be used for the newly configured identity |

The full canonical source is hashed before the model truncates at 128 tokens.
An edit beyond the truncation boundary can therefore trigger regeneration even
if the model would produce the same vector. Names, descriptions and metadata
share that one token budget; the current builder does not balance languages or
reserve space for each field.

## Compatibility and semantic scoring

A stored record is considered for scoring only if:

1. Its model, revision and preprocessing version equal the configured identity.
2. Its source hash equals the current product's canonical source hash.
3. Its vector contains real numeric values, excluding booleans.
4. All values and the vector norm are finite, and the norm is nonzero.
5. Stored dimensions equal payload length.
6. Candidate payload length equals the selected product's payload length.

A valid candidate cannot contribute semantics without a valid selected-product
vector. An invalid/missing selected vector disables semantic contribution for
that request. An invalid candidate alone receives zero contribution while other
compatible candidates can still contribute.

Cosine is computed using validated values and numerically stable norms/summation:

```text
cosine(a,b) = sum((a_i / norm(a)) * (b_i / norm(b)))
semantic_points = 5 * max(0, min(1, cosine(a,b)))
```

| Selected vector | Candidate | Cosine | Added points |
| --- | --- | ---: | ---: |
| [1,0] | [2,0] | 1 | 5 |
| [1,0] | [1,1] | Approximately 0.7071 | Approximately 3.5355 |
| [1,0] | [0,1] | 0 | 0 |
| [1,0] | [-1,0] | -1 | 0 |
| Valid | Missing/stale/incompatible/zero vector | Not compared | 0 |

These tiny vectors explain the arithmetic and are used by fake-provider tests;
the actual selected model generates 384 dimensions.

Negative similarity is not a penalty: a candidate with a negative or unusable
semantic comparison retains its rule score. There is no similarity cutoff that
removes an otherwise eligible public product.

The same model/version identity permits mathematical comparison and reuse for a
future query-to-product search. This implementation does not add a semantic-search
endpoint or establish its retrieval quality. Existing full-text search is retained.

## Postgres storage and optional pgvector

### Table and identity

The migration creates `product_embeddings`:

| Column | Database type/constraint | Meaning |
| --- | --- | --- |
| `product_id` | TEXT, FK to products, ON DELETE CASCADE | Catalog product; physical deletion removes its embeddings |
| `model` | TEXT NOT NULL | Model identifier |
| `model_revision` | TEXT NOT NULL | Pinned weights revision |
| `preprocessing_version` | TEXT NOT NULL | Canonical input policy |
| `dimensions` | INTEGER > 0 | Payload length; not hard-coded to 384 in the portable schema |
| `embedding` | JSONB array; array length equals dimensions | Vector payload |
| `source_text_hash` | TEXT, length 64 | Application-generated SHA-256 source identity |
| `created_at` | TIMESTAMPTZ, default current timestamp | Initial insertion time for this identity |
| `refreshed_at` | TIMESTAMPTZ, default current timestamp | Last successful write for this identity |

Primary key:

```text
(product_id, model, model_revision, preprocessing_version)
```

Repeated refresh upserts this one identity. A different model/revision/preprocessing
identity can coexist rather than overwriting another model's data. There is also
an index on `(model, model_revision, preprocessing_version)` for identity filtering.
No automatic cleanup removes older identities.

The database enforces JSON-array structure, length and basic metadata bounds.
It does not enforce finite numeric components or a nonzero norm. Application
validation is therefore applied both before persistence and before comparison,
including protection from malformed rows inserted outside the normal provider.
The hash constraint checks length, not cryptographic validity or hexadecimal spelling.

Soft-deactivating a product does not cascade-delete its embeddings. Active-product
filtering prevents those rows from becoming recommendations or refresh candidates.

### pgvector comparison path

The storage layout stays JSONB whether or not pgvector is installed. Native scoring
uses the extension's cosine-distance operator:

```sql
1 - ((embedding::text)::vector <=> <selected_vector>::vector)
```

`<=>` is cosine distance, so `1 - distance` is cosine similarity. The result is
clamped to the same nonnegative contribution range used by Python.

| Configured backend | Actual behavior |
| --- | --- |
| `python` | Always use Python cosine |
| `auto` | Use native pgvector if the extension is present and comparison succeeds; otherwise Python |
| `pgvector` | Also falls back to Python if unavailable/failing; this is a preference, not a strict requirement |

Extension presence is checked through `pg_extension`. The code does not create
an extension during a request or baseline migration. An operator can check support
with read-only SQL:

```sql
SELECT name, default_version, installed_version
FROM pg_available_extensions
WHERE name = 'vector';

SELECT extversion FROM pg_extension WHERE extname = 'vector';
```

A supported deployment may enable it through its approved provisioning process:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

The extension itself is free/open source. Hosting, memory and deployment support
are still properties of the chosen Postgres environment; no paid vector service
is introduced by this feature.

There is **no stored native vector column, HNSW index or IVFFlat index** in this
implementation. Casting JSONB and comparing candidates is still a scan. Native
cosine support is useful for compatibility and SQL execution, but it should not
be described as indexed approximate nearest-neighbor retrieval.

## Refresh lifecycle and transaction boundaries

[`refresh_embeddings`](../../app/services/product_embedding_service.py#L112)
accepts an injected provider, exact model/revision, optional product IDs, batch
size, dry-run and force options. Tests use fake providers; the CLI uses the local
provider only when inference is actually needed.

```mermaid
flowchart TD
    IDs[Snapshot active IDs or deduplicate selected IDs] --> Read[Read batch products labels and stored identity]
    Read --> Classify[Classify current versus pending]
    Classify --> Release[Finish read transaction and release connection]
    Release --> Dry{Dry run or no pending rows?}
    Dry -->|Yes| Next[Continue to next batch]
    Dry -->|No| Infer[Infer and validate entire pending batch]
    Infer -->|Generation or validation fails| Failed[Count failed rows and preserve existing vectors]
    Failed --> Next
    Infer -->|Valid output| Write[Open write transaction]
    Write --> Lock[Lock active product row and reread labels]
    Lock --> Same{Canonical source still matches?}
    Same -->|No| Changed[Count changed during refresh; skip old vector]
    Same -->|Yes| Upsert[Upsert exact identity and source hash]
    Changed --> Commit[Commit successful writes in this batch]
    Upsert --> Commit
    Commit --> Next
```

### Phase A: catalog snapshot and read

With no explicit IDs, the service snapshots all active IDs ordered by ID.
Explicit IDs are deduplicated while retaining their input order. A product created
later is not silently added to that snapshot; the next run picks it up.

For each batch it reads active product rows, assignments, and records for the
requested identity. A current hash/identity and valid dimension/norm are needed
to count a row as unchanged. A corrupted but current-hash vector becomes pending
and is repaired without requiring `--force`.

The read `get_db` context ends before calling the provider. The model download,
model load and inference do not hold this catalog connection or read transaction.

### Phase B: generation and validation

The provider must return one vector for each pending input in the same order.
The service validates every vector and requires consistent dimensions within
that generated batch before entering persistence.

A provider error, unavailable provider, wrong result count, invalid numeric
payload or inconsistent batch dimensions marks the entire pending batch failed.
No vector from that generated batch is written. Existing records remain intact,
and later batches can still be attempted.

### Phase C: recheck and persistence

A separate write `get_db` context is opened. For each generated product:

1. Select its still-active product row `FOR UPDATE`.
2. Reread current labels.
3. Rebuild canonical source and compare it with the source sent to the provider.
4. If missing/inactive or changed, count `changed_during_refresh` and skip it.
5. Otherwise upsert its exact identity, dimensions, vector and source hash.

Conflict updates preserve `created_at` and advance `refreshed_at`. The write
context commits at the end of that batch. A database write exception rolls back
that write batch and propagates; previously committed batches are not undone.
It is not folded into the provider-generation `failed` counter.

There is no transaction spanning the whole backfill. Reruns skip valid current
identities and can resume after interruption, generation failures or concurrent edits.

The row lock covers the product row. Labels are reread/compared but are not
explicitly locked by this service. The concurrency test proves an ordinary product
edit during inference is not saved as current; it does not prove protection from
every possible direct-SQL label writer or every transaction-isolation scenario.

## CLI options, counters, and exit status

The CLI requires `--database-url`. It never selects an ambient production URL as
the target. It initializes the connection pool and checks the target's Alembic
revision before work. Configuration supplies default model/revision; it does not
replace the explicit target argument.

The CLI constructs the application's full Settings object. Normal environment
validation still applies; an explicit target does not make other required
production configuration optional.

| Option | Default | Effect |
| --- | --- | --- |
| `--database-url` | Required | Explicit connection target |
| `--product-id` | All active product IDs | Repeatable option selecting specific IDs |
| `--batch-size` | 32 | Allowed range 1–128 |
| `--dry-run` | Off | Compute current/pending classification; do not load model or write embeddings |
| `--force` | Off | Regenerate even unchanged identities |
| `--model` / `--revision` | Configured MiniLM identity | Overrides must be supplied together |

There are no `--provider`, `--database-url-file`, schedule or automatic-retry options.
Custom model overrides use the same local provider/input policy; only the selected
MiniLM setup was benchmarked and verified here.

### Counter meanings

| JSON counter | Meaning |
| --- | --- |
| `scanned` | Number of deduplicated requested/snapshotted IDs considered |
| `unchanged` | Active products with current valid records skipped without inference |
| `missing` | Requested IDs with no currently active product in the batch |
| `pending` | Cumulative products selected for potential generation during the run |
| `refreshed` | Successfully written products |
| `failed` | Pending products whose generation/validation failed |
| `changed_during_refresh` | Generated products no longer matching their input when rechecked |

**`pending` is not a remaining-work counter.** It stays nonzero after those rows
are successfully refreshed. For normal completed classification:

```text
scanned = unchanged + missing + pending
```

A successful initial three-product backfill recorded:

```json
{"changed_during_refresh":0,"failed":0,"missing":0,"pending":3,"refreshed":3,"scanned":3,"unchanged":0}
```

Its unchanged rerun recorded:

```json
{"changed_during_refresh":0,"failed":0,"missing":0,"pending":0,"refreshed":0,"scanned":3,"unchanged":3}
```

A mixed illustrative run might report `scanned=7`, `unchanged=2`, `missing=1`,
`pending=4`, `refreshed=3`, `failed=0` and `changed_during_refresh=1`. Three writes
succeeded, one generated source was rejected after an edit, and one requested ID
was absent/inactive. A rerun is needed for the changed source.

### Exit status

- **0:** no counted generation failures or concurrent-edit rejections. Dry run
  can return 0 with pending work. Missing requested IDs do not make the exit nonzero.
- **1:** the returned statistics contain `failed > 0` or `changed_during_refresh > 0`.
- **2:** argparse validation failure, such as invalid batch size or an incomplete
  model/revision override.
- **Uncaught operational exception:** nonzero process exit; a final JSON summary
  is not guaranteed, for example on database initialization/write failure.

Read counters and logs alongside exit status. Exit 0 alone does not establish
that every explicitly requested ID existed or that a dry run generated anything.

## Frontend rendering and mock behavior

The selected product is loaded normally in the existing page. Below the main
product/safety/FAQ grid and before social content, the page includes:

```tsx
<Suspense fallback={null}>
  <ProductRecommendations productId={product.id} locale={locale} />
</Suspense>
```

The parent does not await a recommendation promise or combine it with product
loading in a blocking `Promise.all`. The nested async component requests four
products and:

- Returns `null` when the list is empty.
- Returns `null` if its request or section-loading work throws.
- Loads the localized heading only when there are products to display.
- Renders the existing `ProductGrid` and `ProductCard` instances when successful.

Headings are `Suggested for you` / `Предложения за вас` in the existing products
translation namespace. Grid/card behavior, pricing, localized navigation, save/cart
actions and existing reveal motion are reused. Existing card analytics retain
their current consent gate; their events are not ranking inputs.

Recommendation fetching is absent from `generateMetadata` and product JSON-LD.
The selected-product response and SEO remain separate from suggested items.

The helper URL-encodes the product ID and adds locale/limit query parameters.
It returns `Promise<ProductListResponse>` and delegates to the existing HTTP
wrapper. Server-side URL resolution uses the existing `API_INTERNAL_URL` convention,
with the public API URL as fallback. Shared product TypeScript models are reused.

With `NEXT_PUBLIC_USE_MOCK_API=true`, the facade lazy-loads the mock module.
The mock filters active rows, excludes the source, applies the same rule weights,
affinity/fallback grouping and stable ties, and converts rows through existing
public-product conversion. It clamps limits and reports missing/inactive sources.
It does not simulate persisted embeddings or semantic inference.

The mock helper accepts a plain string locale and does not reproduce the real
route's entire runtime locale validation. It also relies on existing mock content
localization; there was no broad bilingual mock rewrite. Real API validation and
real localized links are verified separately.

There is no recommendation-specific request deadline. Suspense allows main content
to stream while suggestions are slow, but an indefinitely hanging fetch could
leave that part of the response pending. The section catch handles request/section
loading failures; it is not a new general error boundary for every later card or
client-rendering error.

## Failure handling and diagnosis

### Online failure matrix

| Condition | Recommendation behavior | Main-product implication |
| --- | --- | --- |
| Source missing/inactive | Public 404 | Same domain rule as public detail |
| Valid source, zero candidates | Successful empty list | Suggested section omitted |
| Semantic flag false | Rule ranking only; no embedding query | Model/runtime unnecessary |
| Source vector missing/stale/invalid | All candidates use rules | Product request does not invoke inference |
| One candidate vector unusable | That candidate gets zero semantic points | Candidate still eligible under catalog rules |
| Embedding table/read unavailable | Roll back optional read and use rules | Failed optional SQL does not poison later hydration |
| pgvector absent | Python cosine | No mandatory extension |
| Native pgvector comparison errors | Roll back native savepoint, use Python | Same eligible candidates retained |
| Catalog DB/pool unavailable | 503 recommendation response | Frontend omits suggested section |
| Unexpected backend error | Existing generic 500 handling | Frontend recommendation request failure is omitted |
| Slow fetch | Null fallback while pending | Main content can stream before results |

The application still requires its **overall schema to be at the release's Alembic
head**. Optional-table fallback is not permission to skip migrations or bypass
that existing startup check.

### Why savepoints matter

The source/candidate reads start an implicit transaction inside `get_db`.
`semantic_scores` opens a nested transaction/savepoint for optional reads. Its
pgvector attempt has another nested savepoint. PostgreSQL errors abort their
transaction scope; the corresponding context rolls it back before fallback.

Catching a database exception without that rollback would leave subsequent
catalog/taxonomy queries in an aborted transaction. The missing-table test exercises
an actual renamed table and then confirms public rule hydration can proceed.

### Existing logs to inspect

| Event text | Where | Interpretation |
| --- | --- | --- |
| `Product recommendations unavailable` | Route exception log | Expected catalog/pool failure mapped to 503 |
| `Product embeddings unavailable; using rule-only recommendations` | Embedding service warning | Optional read/validation failure; request falls back |
| `pgvector comparison unavailable; using Python cosine` | Embedding service warning | Native attempt failed; Python remains available |
| `Product embedding generation failed` | Refresh exception log | Pending batch failed inference/validation; inspect counters |

A missing extension normally falls back without a native-error warning.
There is no public response field exposing scores/backend selection and no new
recommendation metrics dashboard. The frontend intentionally has no visible
recommendation error message, so section absence alone does not diagnose the cause.

For an empty/missing section, inspect the endpoint directly, then distinguish
404, 422, 503/500 and a genuine `products=[]` result. For semantics, use dry-run
classification and the configured identity before assuming missing recommendations
mean the model failed.

## Activation and maintenance runbook

These are operator instructions, not operations performed against production in
this task. Choose the actual approved target/cache and ensure the maintenance
host has capacity for the measured runtime.

### 1. Check release/schema prerequisites

- Include migration `0008` as well as recommendation migration `0009`.
- Read `alembic heads` in the release checkout; the shared workspace may contain
  additional unrelated migrations.
- Apply the release migrations through the normal reviewed deployment process.
- Keep semantic scoring disabled while provisioning or evaluating the backfill.

Illustrative commands, with an explicit target supplied by the operator:

```sh
export RECOMMENDATIONS_DB_URL='<approved-target-url>'
DATABASE_URL="$RECOMMENDATIONS_DB_URL" \
MIGRATION_DATABASE_URL="$RECOMMENDATIONS_DB_URL" \
.venv/bin/alembic upgrade head
```

The standard command applies the actual release head, not only this table. It is
not a command to run against a production database merely to inspect recommendations.

### 2. Install optional local inference

```sh
uv pip install --python .venv/bin/python -e '.[embeddings]'
```

The API can run rules without this extra. Install it on the host/interpreter used
for refresh. The verified local environment used Python 3.11.14,
sentence-transformers 5.7.0, Torch 2.15.0, transformers 5.25.1 and NumPy 2.4.6.
These are observed versions, not a committed full dependency lock.

### 3. Preview work

```sh
.venv/bin/python scripts/refresh_product_embeddings.py \
  --database-url "$RECOMMENDATIONS_DB_URL" --dry-run
```

Use this hash-based preview to detect stale vectors. Comparing
`products.updated_at` to `refreshed_at` is not authoritative: prices/stock can
update timestamps without changing the embedding source.

### 4. Refresh/backfill

```sh
export RECOMMENDATIONS_MODEL_CACHE='<persistent-model-cache-directory>'
HF_HOME="$RECOMMENDATIONS_MODEL_CACHE" OMP_NUM_THREADS=2 \
.venv/bin/python scripts/refresh_product_embeddings.py \
  --database-url "$RECOMMENDATIONS_DB_URL" --batch-size 32
```

The first needed inference may download free model files. Later calls reuse the
cache. A persistent path is appropriate for recurring maintenance; the implementation
benchmark used a temporary local cache that operating-system cleanup could remove.

Selected products and offline reuse:

```sh
HF_HOME="$RECOMMENDATIONS_MODEL_CACHE" HF_HUB_OFFLINE=1 OMP_NUM_THREADS=2 \
.venv/bin/python scripts/refresh_product_embeddings.py \
  --database-url "$RECOMMENDATIONS_DB_URL" \
  --product-id lavender-soy-candle --product-id citrus-candle
```

`HF_HUB_OFFLINE=1` needs a complete existing cache; it is not an initial-download
option. Use `--force` only for deliberate regeneration. Model overrides require
both `--model` and `--revision` and should retain compatibility/preprocessing discipline.

### 5. Enable stored-vector scoring

Configure the web application and restart/reload it through its normal release process:

```text
PRODUCT_SEMANTIC_ENABLED=true
PRODUCT_SIMILARITY_BACKEND=auto
```

Default model/revision are the pinned MiniLM identity in `app/config.py`.
Overriding only the CLI identity without matching web settings produces records
that the online lookup will not select.

### 6. Maintain after catalog changes

After creation, update or import, rerun the CLI manually. Source edits become
rule-only until refreshed. No scheduler, event queue or automatic write hook is
provided. A failed batch does not require clearing existing embeddings before rerun.

Read-only storage inspection:

```sql
SELECT model, model_revision, preprocessing_version, dimensions, COUNT(*) AS records
FROM product_embeddings
GROUP BY model, model_revision, preprocessing_version, dimensions;

SELECT product_id, model, model_revision, created_at, refreshed_at
FROM product_embeddings
ORDER BY refreshed_at DESC
LIMIT 20;
```

These queries inventory persisted identities; they do not prove current active-product
coverage or source-hash freshness. Use dry run for those source comparisons.

### Disable/rollback

Set `PRODUCT_SEMANTIC_ENABLED=false` to use rules without reading embeddings.
Removing the independent detail-page section hides recommendations without changing
catalog data. A reviewed migration downgrade drops only the embedding table,
but catalog/reference transactions and the release's other migrations must still
be handled through normal deployment/rollback procedures. No rollback was performed.

## Tests, measurements, and evidence limits

### Test mapping

| Test file | Domain evidence |
| --- | --- |
| [Rule-service tests](../../tests/test_product_recommendation_service.py) | Crafted-later ordering, active/source exclusion, fallback groups, label cap, null categories, creation/ID ties, locale invariance, full-catalog ranking, service bounds |
| [Route tests](../../tests/test_product_recommendation_routes.py) | Shared public shape, detail parity, locale, bounds, exact 404 behavior, empty metadata and 503 failures |
| [Text/vector tests](../../tests/test_product_embedding_service.py) | Unicode/whitespace canonicalization, bilingual hash inputs, excluded operational fields, identity mismatches, known cosine values and invalid dimensions/norms |
| [Persistence/hybrid tests](../../tests/test_product_embedding_persistence.py) | Repeatable refresh, force/dry run, failed-provider preservation, concurrent edits, stale/incompatible/zero vectors, missing table, native fallback, semantic candidates beyond the rule limit, affinity-boundary protection and invalid-vector repair |
| [Frontend section tests](../../frontend/__tests__/components/products/ProductRecommendations.test.tsx) | Localized headings, existing cards/orderability, empty and rejected-load omission |
| [Frontend API/mock tests](../../frontend/__tests__/lib/product-recommendations-api.test.ts) | Encoded ID/query contract, default limit, API errors, deterministic mock facade and bounds |
| [Real streaming test](../../tests/realapp/test_product_recommendation_streaming.py) | Actual Next.js/FastAPI main content before delayed suggestions, en/bg real localized links, empty/error omission with compatible fake vectors enabled |

The streaming test deliberately delays upstream recommendations for five seconds.
It checks that the main product `h1` is present while a file-backed upstream marker
still says pending, then verifies the suggested section arrives later. Directly
awaiting an async component in a unit test would not establish this property.

The actual pgvector test forbids the Python cosine fallback while asserting native
scores/ordering agree with the known Python case. Merely setting the backend to
`pgvector` would not prove native execution because fallback is intentional.

### Recorded checks

| Check | Recorded result | Scope |
| --- | --- | --- |
| Final combined backend run | 144 passed | New recommendation/embedding tests and existing product service/routes/search/taxonomy tests; real pgvector test enabled |
| Final focused persistence/native rerun | 17 passed | After final service typing adjustments |
| Crafted-later cases | 5 passed | Existing focused cart/order behaviors |
| New frontend section/API/mock and detail checks | 9 passed | Relevant changed behavior |
| Real streaming check | 1 passed | Repeated with fake compatible embeddings enabled |
| Frontend TypeScript and ESLint | Passed | Relevant touched files/type contracts |
| Python Ruff and focused mypy | Passed | New service/provider modules and touched Python files |
| OpenSpec strict validation | Passed | 29/29 tasks completed |

The final combined backend run is a selected regression suite, not every backend
module in the repository. Some frontend checks overlapped earlier runs; these
counts are not intended to be added into one unique total.

### Measured resource/query examples

| Measurement | Result | What it establishes |
| --- | --- | --- |
| Rule candidate query with 5,000 disposable products | 4,999 candidates, 4 returned, 11.27 ms measured load; SQL execution 7.533 ms | Catalog-wide rule ranking before output limit on this machine |
| Initial model download/load/first encode | 135.8 seconds | First-use setup/inference timing, not warm-request latency |
| Warm encoding, 32 repetitions of one short bilingual source document, OMP_NUM_THREADS=2 | 0.358 seconds | Local maintenance microbenchmark for this input; not a varied catalog workload |
| Peak process RSS | 749.8 MiB | Observed model/runtime process memory; not a guaranteed maximum |
| Actual model cache disk allocation | Approximately 463 MiB | Downloaded model cache footprint, excluding the installed optional runtime |
| Real offline CLI backfill | 3 refreshed; rerun 3 unchanged, 0 refreshed | Local provider persistence and idempotent no-inference rerun |

The query measurement was **rule-only**, not a 5,000-vector hybrid benchmark.
It used synthetic same-type products with positive stock and no assigned labels,
and measured candidate loading before gallery hydration, HTTP and frontend work.
The model timing excludes end-to-end database backfill overhead for a large catalog.
A warm batch timing cannot be presented as recommendation API latency or production
capacity. Paid inference fees are zero; CPU/RAM/disk/hosting are real operational resources.

### Reproduction prerequisites

Tests use a disposable local Postgres target and template/worker clones. The root
harness creates/drops databases and cleans test rows. A production URL must never
be supplied to that harness. Seed taxonomy changes must be restored or avoided;
new tests use test-owned data and fake embedding providers.

```sh
export RECOMMENDATIONS_TEST_DB_URL='<disposable-local-test-url>'
DATABASE_URL="$RECOMMENDATIONS_TEST_DB_URL" \
.venv/bin/pytest -n 2 \
  tests/test_product_recommendation_service.py \
  tests/test_product_recommendation_routes.py \
  tests/test_product_embedding_service.py \
  tests/test_product_embedding_persistence.py
```

Native-vector verification needs a disposable Postgres environment with the
extension available, such as the free `pgvector/pgvector:pg16` test image:

```sh
DATABASE_URL="$RECOMMENDATIONS_TEST_DB_URL" RUN_PGVECTOR_TEST=1 \
.venv/bin/pytest -n 0 tests/test_product_embedding_persistence.py
```

The opt-in streaming test launches temporary FastAPI/Next.js processes and needs
installed frontend dependencies. It disables external analytics/courier/email
integrations and uses fake embeddings:

```sh
DATABASE_URL="$RECOMMENDATIONS_TEST_DB_URL" RUN_RECOMMENDATION_STREAMING_TEST=1 \
.venv/bin/pytest -n 0 tests/realapp/test_product_recommendation_streaming.py

cd frontend
npx vitest run \
  __tests__/components/products/ProductRecommendations.test.tsx \
  __tests__/lib/product-recommendations-api.test.ts \
  __tests__/app/product-detail.test.tsx
```

No application test calls a paid provider or changes production data. The real
local-model measurement was a separate manual experiment on synthetic/disposable
catalog text. Disposable containers were removed after implementation verification.

## Known limitations and follow-up decisions

| Current limit | Practical implication | Follow-up requires |
| --- | --- | --- |
| Manually selected rule weights | Explainable policy, but no measured shopper-relevance/conversion claim | Curated relevance judgments or an agreed product experiment before tuning |
| 128 shared input tokens | Long descriptions/one language can crowd out other source fields | A balanced text policy or larger model, new preprocessing identity, resource/relevance evaluation |
| Whole-catalog semantic scan | All eligible rows/vectors may be loaded despite output limit 12 | Catalog-size measurements before vector indexes, shortlists or caching |
| JSONB casts with pgvector | Native cosine does not provide an ANN index | Explicit schema/index/deployment decision for a larger catalog |
| Partial embedding coverage | Close ranks can favor candidates with current vectors | Backfill coverage checks and relevance evaluation; no request-time inference |
| No dedicated request timeout | Main content streams, but a hung suggestion fetch can stay pending | Coordinated recommendation-specific HTTP deadline/failure policy |
| No automatic refresh hooks/scheduler | New/edited content uses rules until a manual refresh | Operational schedule/event design with failure isolation |
| Multiple stored identities | Old model/version rows can accumulate | Explicit retention/cleanup policy; no automatic deletion currently |
| Product-row lock and hash recheck | Protects the implemented refresh path; not every direct label-SQL race | Stronger transactional requirements and adversarial concurrency tests if needed |
| No feature-specific snapshot isolation across request queries | Under normal Postgres read-committed isolation, live edits can occur between reads | An explicit snapshot/isolation policy if atomic catalog snapshots are required |
| Floating-point comparisons | Deterministic for the same data/backend; near-equal results can differ slightly across Python/native precision or environments | A rounding/tie policy if cross-backend bit-identical ranks become a requirement |
| Tests emphasize correctness/fallback | They do not establish Bulgarian/English recommendation quality | A representative bilingual product relevance set |
| No production rollout verification | Local implementation evidence does not prove deployed provider capacity or catalog coverage | Approved release/backfill plus runtime checks on the target |

These are documented implementation boundaries and possible future decisions,
not changes made by this documentation update. Personalized tracking, the older
ML sandbox experiments, R2 work and GDPR work remain separate scopes.

## Appendix: original plan and implementation timeline

<details>
<summary>Expand the original planning review and implementation-session record</summary>

The material below preserves the original investigation, proposed choices,
approval stages and intermediate verification results. Statements about pending
work, an uncommitted prerequisite or missing code describe their earlier snapshot.
The implementation reference above is authoritative for the current feature.

### Original review

Reviewed: 2026-12-03. Branch: `suggestions-for-you`.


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

</details>
