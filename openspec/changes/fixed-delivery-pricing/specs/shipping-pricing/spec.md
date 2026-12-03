## MODIFIED Requirements

### Requirement: Real-time shipping cost calculation
The system SHALL expose `POST /v1/delivery/calculate` with the existing request/response structure and return fixed customer prices, without courier calculation calls or cart-weight queries. Below €50, Sofia (`София`/`Sofia`, trimmed and case-insensitive) SHALL cost 400 cents and other Bulgarian destinations 600 cents, for all delivery methods. A specific office SHALL use its catalogue city; a door address SHALL use its city.

#### Scenario: Both couriers have the same fixed price
- **WHEN** a preview requests both couriers for Sofia with an item subtotal below €50
- **THEN** each price is 400 cents without contacting either courier

#### Scenario: Office city cannot be forged
- **WHEN** an office outside Sofia is requested with a supplied city of Sofia
- **THEN** the preview uses the catalogue city and returns 600 cents below the threshold

### Requirement: Free shipping threshold
The system SHALL set shipping to zero for an effective item subtotal of at least 5000 cents, across all delivery methods. Order creation SHALL compute that subtotal server-side after discounts.

#### Scenario: Boundary prices
- **WHEN** Sofia orders have effective subtotals of 4999, 5000 and 5001 cents
- **THEN** their respective shipping fees are 400, 0 and 0 cents

### Requirement: Price provenance
New quotes and orders SHALL use price source `fixed`, `is_fallback=false` and `quoted_at=null`, including free shipping. Historical `live`, `table` and `flat` sources SHALL remain readable without repricing historical orders.

#### Scenario: Fixed price is not an estimate
- **WHEN** a fixed price is returned or stored
- **THEN** it is marked fixed and non-fallback with no quote timestamp

## REMOVED Requirements

### Requirement: Fallback pricing on courier API failure
**Reason**: Customer fees do not depend on courier pricing APIs.
**Migration**: Use fixed city rates, including during courier pricing outages.
