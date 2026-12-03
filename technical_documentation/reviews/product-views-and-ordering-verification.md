# Product views and admin catalogue ordering

Verified 2026-12-03 on `products-fine-tune`.

## Result

- Products offers Grid, Compact grid and List; the browser remembers the view across reloads and locale changes. View selection retains product order, filters, sorting and pagination.
- Default browsing follows the existing admin Product Types order, with newest products within each type and stable ID tie-breaks. Initial taxonomy puts Candles first; admin changes take precedence.
- Explicit price/name/newest sorts work across the full match set before pagination. Default search remains relevance-based.
- Migration `20261203_0011` adds Souvenirs / Сувенири after existing types. Existing same-slug terms, names, activation state, priorities and product assignments are preserved. Downgrade deliberately retains the term.
- Admin reordering normalizes priorities through the existing API so tied ranks cannot unexpectedly move a third type. A failed update refreshes the persisted list and keeps the error visible and announced.

## Automated verification

Backend command:

```sh
.venv/bin/pytest -n 2 tests/test_product_catalog_ordering.py tests/test_product_service.py tests/test_product_routes.py tests/test_locale_products.py tests/test_product_taxonomy_filters.py tests/test_taxonomy_migration.py tests/test_taxonomy_service.py tests/test_taxonomy_review_gaps.py tests/realapp/test_taxonomy_routes.py
```

The combined run passed 198 tests and exposed one old two-type seed assumption in the last-active-type guard test. After making that expectation independent of the number of default types, the affected taxonomy modules passed all 53 tests:

```sh
.venv/bin/pytest -n 2 tests/test_taxonomy_review_gaps.py tests/test_taxonomy_service.py
```

These checks cover migration conflict preservation, bilingual taxonomy, admin-to-public ordering through real middleware, stable pagination, tied ranks/timestamps/prices, inactive types, discounted prices, localized name fallback, explicit search sorts and default search relevance.

Frontend checks covered the following modules, with 64 tests passing across the focused runs and affected-file rerun:

```sh
cd frontend
npx vitest run __tests__/components/products/ProductViews.test.tsx __tests__/components/products/ProductListingClient.test.tsx __tests__/components/products/ProductRecommendations.test.tsx __tests__/components/admin/TaxonomyManager.test.tsx __tests__/lib/product-catalog-ordering.test.ts __tests__/lib/api-locale.test.ts __tests__/lib/mock-api.test.ts __tests__/app/product-detail.test.tsx
npx vitest run __tests__/components/admin/TaxonomyManager.test.tsx
npx vitest run __tests__/app/homepage-rebrand.test.tsx __tests__/app/sitemap.test.ts __tests__/pages/account.test.tsx __tests__/lib/product-recommendations-api.test.ts
npm run typecheck
```

The first group passed 50 tests and exposed a missing alert role; the affected admin module then passed both tests after the fix. The additional homepage/sitemap/account/recommendation group passed 13 tests. Type checking passed.

Scoped Python Ruff checks, `git diff --check`, and `openspec validate add-product-views-and-ordering --strict` passed.

## Browser verification

Used an isolated migrated PostgreSQL database, local API on port 8002 and Next.js on port 3002. Test data included 30 products, more candles than fit on page one, souvenirs, a box, discounts, long Bulgarian names, missing-image placeholders and a crafted-later product. Existing local catalogue data was not changed.

The complete browser flow passed:

1. Confirm Candles leads the default catalogue across pages.
2. Move Souvenirs to first place through the admin UI and confirm storefront order changes.
3. Select a price sort and confirm it overrides type priority; search and select name sorting.
4. Switch view and reload while retaining filters/sort/page.
5. Save a product and add it to the cart through the list view.
6. Check all three views at 320, 390, 768, 1024 and 1440 pixels in English and Bulgarian: 30 customer layout/language combinations, with no page or button overflow and no browser page errors.
7. Check keyboard selection and reduced-motion behavior.

Screenshots were visually reviewed. Local reproduction/evidence files are in the ignored `.tmp/product-views/` directory:

- `e2e.mjs`: browser flow and responsive checks.
- `browser-results.json`: measurements and results.
- `bg-320-compact.png`, `bg-320-list.png`, `en-1440-grid.png`, `en-1440-compact.png`, `en-1440-list.png`: representative layouts.

An existing signed-in admin header overflow was observed in Bulgarian at tablet width. The user is handling that separate fix. The responsive matrix above checks customer browsing; the admin ordering flow was checked at desktop width.

## Release handoff

Apply migration `20261203_0011` through the normal release process. Before release, inspect the target database for an equivalent Souvenirs term under a different slug. The local read-only inspection found Candles, Boxes and Christmas balls, with no equivalent Souvenirs term. The migration was exercised in isolated test databases, not applied to the regular local catalogue or production.

Concurrent cart, discovery controls, product-detail and header changes were preserved. The product-views commit excludes unfinished discovery-controls, product-detail and header changes, including their edits in shared files. An isolated snapshot of the staged feature passed 21 focused frontend tests across product views, the existing listing controls, admin ordering, mock catalogue ordering, homepage and sitemap; type checking also passed. The earlier browser matrix was run with the concurrent working-tree UI changes present. No application deployment or regular-database migration was performed.
