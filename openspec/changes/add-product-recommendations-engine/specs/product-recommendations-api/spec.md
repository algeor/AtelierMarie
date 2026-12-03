## ADDED Requirements

### Requirement: Public product recommendations API
The backend SHALL expose a public recommendations endpoint for a selected active product.

#### Scenario: Recommendations returned for active product
- **WHEN** `GET /v1/products/{product_id}/recommendations` is requested for an active product with related active candidates
- **THEN** the response uses existing ProductListResponse/ProductResponse models with page 1, effective limit, and total eligible candidates before truncation

#### Scenario: Current product excluded
- **WHEN** recommendations are requested for a product
- **THEN** the selected product is not included in the returned products

#### Scenario: Inactive products excluded
- **WHEN** inactive products match recommendation rules
- **THEN** inactive products are excluded from the returned recommendations

#### Scenario: Unknown product returns not found
- **WHEN** recommendations are requested for a missing or inactive product ID
- **THEN** the API returns the same not-found error behavior as public product detail

#### Scenario: Empty recommendations are valid
- **WHEN** no eligible recommendation candidates exist
- **THEN** the API returns an empty product list with total `0`

### Requirement: Rule-based recommendations work without embeddings
The backend SHALL provide deterministic recommendations using product metadata before semantic scoring is added.

#### Scenario: Shared taxonomy increases ranking
- **WHEN** candidate products share product type, category, or labels with the selected product
- **THEN** those shared signals increase the candidate recommendation score

#### Scenario: Orderability influences ranking
- **WHEN** eligible candidates differ by stock/orderability or featured status
- **THEN** orderable and featured products can be boosted without allowing inactive products into results

#### Scenario: Stable tie-breaks
- **WHEN** two candidate products have the same recommendation score
- **THEN** the system applies creation date descending and product ID ascending after matching-group and score ordering, independently of request locale

#### Scenario: Rule-only fallback is authoritative
- **WHEN** no embedding data exists
- **THEN** the recommendations endpoint still returns rule-ranked recommendations where possible

### Requirement: Recommendation request limits are bounded
The recommendations API SHALL enforce bounded limits to protect query cost.

#### Scenario: Default limit applied
- **WHEN** recommendations are requested without a limit
- **THEN** the system returns at most four recommendations with response limit 4

#### Scenario: Excessive limit is clamped
- **WHEN** recommendations are requested with a limit above the supported maximum
- **THEN** the system clamps the limit to 12 and returns the effective response limit

#### Scenario: Invalid limit rejected or normalized
- **WHEN** recommendations are requested with an invalid limit
- **THEN** zero, negative, and noninteger limits are rejected with the existing HTTP 422 validation envelope

### Requirement: Catalog fallback remains deterministic
The backend SHALL return taxonomy matches ahead of catalog fallback candidates without requiring customer activity data.

#### Scenario: Matching candidates do not fill the limit
- **WHEN** fewer taxonomy matches exist than the requested limit
- **THEN** remaining slots are filled from the active public catalog using commercial boosts and stable ordering

#### Scenario: Crafted-later candidate is eligible
- **WHEN** an active candidate has zero stock
- **THEN** it remains eligible and exposes the existing crafted-later orderability fields

#### Scenario: Expected database failure
- **WHEN** database or connection-pool availability prevents recommendation loading
- **THEN** the API returns a standard HTTP 503 error envelope instead of a false successful empty result

### Requirement: API recommendation tests cover public behavior
The backend SHALL include service and route tests for the public recommendation behavior.

#### Scenario: Route test covers successful recommendations
- **WHEN** a route test requests recommendations for a seeded product
- **THEN** it verifies the response contains only eligible recommended products

#### Scenario: Service test covers ranking
- **WHEN** a service test seeds candidates with different taxonomy overlap
- **THEN** it verifies higher-overlap candidates rank above lower-overlap candidates

#### Scenario: Route test covers not found
- **WHEN** a route test requests recommendations for a missing product
- **THEN** it verifies the not-found response
