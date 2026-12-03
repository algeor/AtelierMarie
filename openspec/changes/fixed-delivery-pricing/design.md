## Context
The user approved fixed pricing for every delivery option, retaining the €50 free-shipping threshold and immediate browser display with independent backend enforcement.

## Decisions
- Store rates as integer-cent code constants (400/600/5000); do not add admin controls. Sofia matches only `София` or `Sofia`, after trimming and case normalization. Surrounding settlements cost €6.
- One backend helper computes shipping from destination city and effective item subtotal. Checkout uses actual database prices after discounts. Office city is resolved and persisted from the validated office catalogue, never trusted from the request.
- One frontend helper is shared by checkout and mock APIs. Derive shipping during render and submission, without a quote effect, debounce or selected-quote state. Missing destination means pending; existing delivery validation still gates submission. Editing a selected door city clears the submitted city/postcode until another suggestion is selected.
- Retain the delivery calculation endpoint's payload and response envelope for compatibility; resolve catalogue office cities and use the fixed helper. No courier calculation calls or weight query. Preview subtotal remains advisory; order creation independently computes its own.
- Add `fixed` to shared source types; new orders/previews always use `fixed`, non-fallback and null quote time, including free delivery. Legacy literals and stored orders remain readable. Valid legacy shipping inputs are accepted but cannot override server pricing.
- Keep delivery availability, address/office lookup, payment and fulfillment flows. Remove the quote comparison UI from checkout; show bilingual fixed-rate guidance instead.

## Verification
Test destination normalization, all delivery modes, threshold boundaries after discounts, stale selection invalidation, forged shipping/city inputs, preview compatibility and mock parity. Verify real API order persistence and mocked payment-session amounts; inspect bilingual desktop/320px checkout. Run affected tests first, then one backend invocation with four xdist workers followed by four concurrent frontend shards. No live payments or courier writes.

## Rollout
Deploy backend and frontend together. Existing orders keep their stored shipping and totals. No data migration is required; legacy request fields remain accepted for compatibility.
