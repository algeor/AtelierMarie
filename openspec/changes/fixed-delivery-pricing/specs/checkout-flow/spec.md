## MODIFIED Requirements

### Requirement: Shipping cost included and validated at checkout
`POST /v1/orders` SHALL independently compute fixed shipping from validated delivery and the actual discounted item subtotal. It SHALL persist 400 cents for Sofia, 600 cents elsewhere in Bulgaria, or zero from 5000 cents. Client shipping fields SHALL remain accepted for compatibility but SHALL NOT determine persisted shipping. Office destinations SHALL use and persist the catalogue city. Total SHALL equal item subtotal plus shipping.

#### Scenario: Client cannot underpay shipping
- **WHEN** a client submits zero or a previous courier's fee for a Sofia order below €50
- **THEN** shipping is 400 cents and the stored/payment total includes that fee

#### Scenario: Forged office city
- **WHEN** the client names Sofia for an office whose catalogue city is Burgas
- **THEN** the order stores Burgas and charges 600 cents below €50

### Requirement: Shipping price provenance persisted on the order
New orders SHALL store `shipping_price_source=fixed`, `shipping_is_fallback=false`, and `shipping_quoted_at=null`. Existing historical order prices and provenance SHALL remain unchanged.

#### Scenario: Submitted provenance is advisory
- **WHEN** a client submits legacy flat/fallback metadata
- **THEN** the new order stores fixed, non-fallback provenance with no timestamp

### Requirement: Checkout converts cart to order atomically
The system SHALL expose `POST /v1/orders` accepting customer_email, customer_name (optional), delivery (required object), shipping_cents (optional advisory integer), and notes (optional). The `delivery` object SHALL contain: method ("office" or "door"), and either an `office` sub-object (courier, office_id, office_name, office_type, phone) or a `door` sub-object (courier, city, postal_code, street, building, apartment, phone). The endpoint SHALL use `BEGIN IMMEDIATE` to acquire a write lock at transaction start, then atomically validate stock, validate delivery data, derive fixed shipping from the validated destination and effective item subtotal, create an order with status "pending", snapshot product names and **effective (discounted) prices** into order_items, store delivery details and shipping cost, decrement product stock, and clear the session's cart — all within that transaction. The checkout operation SHALL capture `now` once inside the transaction and use that timestamp for every effective-price computation in the order. The price snapshotted into `order_items.price_cents` SHALL be each product's effective price at checkout time (computed by the shared pricing helper); the customer is charged the discounted amount. On success it SHALL return the created order with HTTP 201.

#### Scenario: Successful checkout with office delivery
- **WHEN** a session with cart items sends `POST /v1/orders` with valid email, delivery `{method: "office", office: {courier: "speedy", office_id: "speedy-sf-001", office_name: "Speedy офис София Център", office_type: "office", phone: "+359888123456"}}`, and shipping_cents 630
- **THEN** an order is created with status "pending", delivery_method "office", delivery_courier "speedy", delivery_details containing the full office object, items_total_cents computed from items, shipping_cents 400 below €50, total_cents = items_total_cents + shipping_cents, cart cleared, and response is HTTP 201

#### Scenario: Successful checkout with door delivery
- **WHEN** a session with cart items sends `POST /v1/orders` with valid email, delivery `{method: "door", door: {courier: "econt", city: "София", postal_code: "1000", street: "бул. Витоша 100", building: "А", apartment: "12", phone: "+359877654321"}}`, and shipping_cents 720
- **THEN** an order is created with status "pending", delivery_method "door", delivery_courier "econt", delivery_details containing the full door object, items_total_cents computed from items, shipping_cents 400 below €50, total_cents = items_total_cents + shipping_cents, cart cleared, and response is HTTP 201

#### Scenario: Successful checkout with free shipping
- **WHEN** a session with cart items totaling ≥ 5000 cents (€50) sends `POST /v1/orders` with valid delivery and shipping_cents 0
- **THEN** an order is created with shipping_cents 0, total_cents = items_total_cents, and the response confirms free shipping

#### Scenario: Checkout snapshots the discounted price
- **WHEN** a product with `price_cents` = 3250 and an active 20% discount is checked out
- **THEN** the resulting `order_items.price_cents` for that product is 2600, and the order total reflects the discounted amount

#### Scenario: Discount expiry between cart view and checkout charges current price
- **WHEN** a windowed discount expires after the customer views the cart but before checkout
- **THEN** the checkout snapshots the post-expiry price (the discount is no longer active), consistent with live pricing

#### Scenario: Checkout with empty cart fails
- **WHEN** a session with no cart items sends `POST /v1/orders`
- **THEN** the API returns HTTP 400 with error code "EMPTY_CART" and message "Cart is empty", no order is created

#### Scenario: Checkout with insufficient stock fails
- **WHEN** a session has product X with quantity 5 in cart but product X has only 2 in stock
- **THEN** the API returns HTTP 409 with error details identifying product X, requested quantity 5, and available quantity 2; no order is created, cart is unchanged, stock is unchanged

#### Scenario: Checkout with missing delivery object fails
- **WHEN** a session sends `POST /v1/orders` with valid email but no delivery object
- **THEN** the API returns HTTP 422 with validation error "delivery field is required"

#### Scenario: Checkout with invalid delivery method fails
- **WHEN** a session sends `POST /v1/orders` with delivery `{method: "drone"}`
- **THEN** the API returns HTTP 422 with validation error indicating method must be "office" or "door"

#### Scenario: Office delivery missing office details fails
- **WHEN** a session sends `POST /v1/orders` with delivery `{method: "office"}` but no office sub-object
- **THEN** the API returns HTTP 422 with validation error "office details required when method is office"

#### Scenario: Door delivery missing required address fields fails
- **WHEN** a session sends `POST /v1/orders` with delivery `{method: "door", door: {courier: "speedy"}}` (missing city, postal_code, street, phone)
- **THEN** the API returns HTTP 422 with validation errors for each missing required field

#### Scenario: Submitted shipping is advisory
- **WHEN** a session submits shipping_cents 100 for a Sofia order below €50
- **THEN** the order is created with server-enforced shipping_cents 400
