# Focused validation

Final checks ran in `/tmp/atelier-recovery-worktree`. The user requested focused tests only; no full suite was run by this task for final validation.

| Check | Result |
| --- | --- |
| Payment integration, order routes and payment rate limits | 157 tests passed; exit 0. |
| Checkout, confirmation, retry, order details, cart, recovery helpers and mock API | 130 tests passed in 10 files; exit 0. |
| Frontend typecheck | Exit 0. |
| Ruff on changed backend files/tests | All checks passed; exit 0. |
| Scoped Git whitespace check | Exit 0. |
| EN/BG browser flow at 320×568 | Both scenarios passed; exit 0. |

Backend command:

```sh
.venv/bin/pytest tests/test_payment_integration.py tests/realapp/test_order_routes.py tests/test_payment_rate_limit_service.py -n 1 -q
```

Frontend command:

```sh
npm --prefix frontend run test -- --maxWorkers=3 __tests__/app/checkout.test.tsx __tests__/app/order-confirmation.test.tsx '__tests__/app/orders/[id].test.tsx' __tests__/app/orders/retry-payment.test.tsx __tests__/components/cart/CartDrawer.test.tsx __tests__/components/cart/CartItem.test.tsx __tests__/components/checkout/DeliverySection.test.tsx __tests__/lib/paymentRecovery.test.ts __tests__/lib/payment-recovery-api.test.ts __tests__/lib/mock-api.test.ts
```

The single backend worker and three frontend workers stayed within the shared four-worker limit. An earlier backend attempt was stopped after detecting another task's suite; that attempt is excluded from these results.

Security cases cover wrong tokens, ownership, cancelled/paid/expired states, rate limits, competing database connections, provider timeout replay, persistence failure replay, closed session reuse rejection and eligibility changes during provider I/O. Browser recovery preserves token/locale and returns to a pending mock order using client navigation.

`browser-results.json` records geometry and blocked requests. Cart controls measure 44×44px and are visible initially; invalid delivery controls are brought into the viewport. No horizontal overflow, page errors or translation formatting errors were observed.

Stripe and fulfillment were faked/intercepted. These results do not validate real provider handoff, webhook delivery, courier services or email delivery.
