# Validation results

## Passing checks
- Final affected backend run: **86 passed** (four xdist workers). Covers fixed-rate helper, preview API, server-enforced order persistence, office catalogue trust, threshold boundaries/discounts, and fake Stripe amount.
- Final affected frontend run: **65 passed across seven files** (four workers). Covers checkout, destination invalidation, price helper, mock parity, confirmation, analytics and mock Econt fulfillment.
- English/Bulgarian browser runs: **four passed**, desktop and 320px. Sofia €4 and Plovdiv €6 persist through confirmation; courier switches require no pricing request. No horizontal overflow, browser errors or real order/payment writes.
- Ruff, changed-component ESLint and strict OpenSpec validation passed. TypeScript initially passed before concurrent auth/account workspace edits.

## Full-suite runs and limits
Full suites were run sequentially with at most four test workers active. No overlapping backend runs were launched. All process outputs and exit statuses were captured.

- Backend command: .venv/bin/pytest tests/ -n 4 --dist worksteal — 1916 passed, 3 failed, 2 skipped; exit 1. Two discount tests assumed zero shipping and were corrected; they pass in the final affected run. The remaining secure-session test also fails in isolation: tests/realapp/test_fixture_isolation.py::test_real_client_retains_its_secure_session_across_requests expects a Secure cookie while the existing middleware disables Secure in development mode. No session/auth code was changed for this feature.
- Frontend commands: npm --prefix frontend run test -- --shard=N/4 --maxWorkers=1, N=1,2,3,4 concurrently. Every shard exited 1. Original counts: shard 1 = 130 passed/2 failed; shard 2 = 95/2; shard 3 = 155/1; shard 4 = 138/9. Two related tests (analytics quote-card selection and mock Econt catalogue metadata) were corrected and pass in the final affected run. Other failures concern FAQ request context, admin-sidebar API mocks, dashboard intl/animation fixtures, and concurrent auth/logout/callback work. Full-suite success is not claimed.
- Final TypeScript rerun reports four errors in frontend/__tests__/pages/account.test.tsx: its mocks lack newly added auth/saved-product context fields from concurrent workspace edits. Pricing files have no reported type errors. Changed-component ESLint still passes.

## Evidence
Browser artifacts and the reproducer are in codex/notes/2026-12-03-fixed-delivery-pricing-evidence/. Logs are retained at /tmp/atelier-fixed-pricing-{backend-full,backend-final-targeted,frontend-shard-1,frontend-shard-2,frontend-shard-3,frontend-shard-4,frontend-final-targeted,typecheck-final,lint-final}.log.

Browser validation uses in-memory mock orders. Real courier fulfillment and real payment-provider writes were not exercised.
