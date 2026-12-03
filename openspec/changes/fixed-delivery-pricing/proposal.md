## Why
Checkout currently retains asynchronous courier quotes across delivery changes, allowing a previous quote to be submitted. The approved business rule is a fixed customer delivery charge: €4 in Sofia, €6 elsewhere in Bulgaria, and free delivery for discounted item subtotals of €50 or more.

## What Changes
- Apply the same fixed rates to both couriers, offices, lockers, door and in-house delivery.
- Show the rate immediately in checkout and independently enforce it when creating orders.
- Keep the calculation endpoint compatible while returning fixed prices without courier calls.
- Preserve historical order prices; mark new prices as fixed, non-fallback.
- Update English/Bulgarian copy, mocks and regression coverage.

## Capabilities
### Modified Capabilities
- `shipping-pricing`: Fixed city-based rates and provenance.
- `checkout-flow`: Server-enforced prices and catalogue-derived office cities.
- `checkout-ui`: Immediate prices without courier quote requests.
- `courier-delivery`: Delivery selection with fixed rates.

## Impact
Backend pricing, delivery/order APIs, frontend checkout, mock orders, translations and tests. No new dependency or database migration. Keyboard-suggestion accessibility, payment recovery, courier fulfillment and unrelated workspace changes are outside this change.
