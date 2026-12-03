# Checkout, cart and payment recovery

Shipping remains fixed at €4 for Sofia and €6 elsewhere, with free delivery at a €50 effective subtotal (existing commit `695cf7c`).

## Parallel workflow

Three workers owned independent files while the coordinator integrated shared translations, mocks, payment links and validation. Workers preserved other edits and did not stage or commit.

| Owner | Work |
| --- | --- |
| Checkout | City comboboxes, labels/error descriptions, first-error focus/scroll, clearing corrected errors and final-total COD eligibility. |
| Payments | Manual confirmation/retry actions, token preservation and backend session concurrency/idempotency. |
| Cart | Compact pinned subtotal/checkout footer, scrolling reassurance and 44px product-specific controls. |
| Coordinator | EN/BG copy, mock COD enforcement, mock retry API, shared recovery helper, focused validation and scoped commit. |

The final integration uses an isolated worktree to avoid other tasks' temporary commit-hook stashes. No new service, dependency or database migration is required.

## Payment behavior

- Confirmation and retry pages offer manual status refresh, payment continuation and order details. Loading the retry page performs no payment POST.
- Recovery links preserve locale and the return token; backend session/user ownership remains required.
- Paid, cancelled, non-card and expired orders cannot retry. Transient failures keep an explicit retry action.
- A nonblocking PostgreSQL transaction advisory lock serializes payment preparation across processes. Competing requests return `409 PAYMENT_IN_PROGRESS`.
- Initial creation and recovery share a stable order-based Stripe idempotency key. Provider timeouts or persistence failures do not rotate the key. Existing open sessions are reused; closed/unknown sessions are never replaced.
- Persistence checks eligibility atomically after provider I/O and does not downgrade payment/cancellation state. A newly created session is expired if eligibility was lost.
- Mock retries stay local and keep payment pending. Client navigation preserves the browser's in-memory order.

## Validation

The user requested focused tests only because other agents are active. Backend runs are serialized; at most four test workers are active across suites.

- EN/BG browser checks at 320×568: keyboard city selection after a >200ms pause, visible/focused delivery errors, correction clearing, 44×44 cart controls visible initially, pending-card actions, token preservation, status refresh and local retry returning to confirmation. No horizontal overflow, page errors or translation formatting errors.
- All backend/provider network writes are blocked in browser checks. Next.js development diagnostics may also be blocked.
- Backend security checks use fake Stripe boundaries and independent database connections for concurrency tests. No real payments, courier writes or email delivery are exercised.

Final focused-test commands and outcomes are recorded in `validation.md`.

Run the browser harness with `PLAYWRIGHT_MODULE` pointing to a Playwright installation and `RECOVERY_ORIGIN` pointing to a local mock frontend. Output defaults to `/tmp/atelier-checkout-recovery-browser`.
