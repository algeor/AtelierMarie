## MODIFIED Requirements

### Requirement: Delivery section in checkout page
Checkout SHALL keep delivery method, courier and destination selection while showing fixed delivery guidance in English and Bulgarian: €4 for Sofia, €6 elsewhere in Bulgaria, free from €50. It SHALL NOT request courier prices.

#### Scenario: Delivery selection
- **WHEN** a shopper selects an enabled courier and completes an office or door destination
- **THEN** the fixed shipping rate appears immediately and existing delivery validation applies

### Requirement: Shipping price in order summary
Checkout SHALL derive shipping synchronously from the current destination and effective item subtotal. Below €50 a missing destination SHALL show pending shipping and no final total; free shipping SHALL remain zero. Editing a confirmed door city SHALL invalidate the previous submitted destination until a new selection is confirmed.

#### Scenario: Rapid selection and submit
- **WHEN** a shopper changes a valid destination or courier and immediately submits
- **THEN** summary and submission use the current fixed rate, with no previous quote state

#### Scenario: Editing a selected city
- **WHEN** a shopper edits a confirmed city without selecting a replacement
- **THEN** the previous city cannot be submitted and paid shipping is pending

### Requirement: Order submission with shipping
Checkout SHALL submit the current fixed shipping value and fixed provenance alongside validated contact, delivery and payment details. It SHALL preserve the existing success redirect and error behavior.

#### Scenario: Sofia submission
- **WHEN** a valid Sofia order below €50 is submitted
- **THEN** its shipping field is 400 cents without waiting for a pricing request

## REMOVED Requirements

### Requirement: Courier comparison cards
**Reason**: Both couriers charge the same fixed customer fee.
**Migration**: Keep existing courier selection and replace pricing cards with fixed-rate guidance.
