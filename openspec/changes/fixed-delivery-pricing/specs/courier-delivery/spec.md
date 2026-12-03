## MODIFIED Requirements

### Requirement: City/location entry (step 2)
The system SHALL retain courier city/office lookup and door-city suggestions. City selection SHALL determine a fixed rate without calling courier pricing APIs. Editing a confirmed door city SHALL clear the submitted city/postcode until another suggestion is selected.

#### Scenario: Select another city
- **WHEN** a shopper changes the confirmed destination from Sofia to Plovdiv below €50
- **THEN** the shipping fee changes immediately from 400 to 600 cents

### Requirement: Courier provider selection (step 4)
The system SHALL allow selection among enabled couriers and show the associated office picker or address form. Switching couriers SHALL clear an incompatible office selection and SHALL NOT request prices.

#### Scenario: Switch courier for a door destination
- **WHEN** a shopper switches from Econt to Speedy for the same Sofia door address
- **THEN** the fee remains 400 cents below €50

### Requirement: Final shipping price display (step 6)
The system SHALL show fixed shipping in the summary using the selected destination: 400 cents for Sofia, 600 cents elsewhere, and zero from €50. Courier, weight and delivery mode SHALL NOT affect that fee.

#### Scenario: In-house delivery
- **WHEN** in-house delivery is available and a Sofia address is entered for a subtotal below €50
- **THEN** shipping is 400 cents

### Requirement: Office picker for office delivery (step 5a)
The system SHALL provide a searchable office picker when the customer has selected office pickup and a courier. The picker SHALL show offices filtered by the previously entered city. Each office SHALL display its name, address, type (office vs locker), and working hours. The picker SHALL support filtering by type (offices only, lockers only, or all).

#### Scenario: Customer sees offices for selected city and courier
- **WHEN** customer has selected Speedy and city "София"
- **THEN** the system queries `GET /v1/delivery/offices?courier=speedy&city=София` and displays matching offices and lockers

#### Scenario: Customer filters to lockers only
- **WHEN** customer clicks "Автомати" filter in the office picker
- **THEN** only automated parcel terminals (type "apt") are shown, with locker icons

#### Scenario: Customer selects an office
- **WHEN** customer clicks on "Speedy офис София Център - бул. Витоша 50" from the office list
- **THEN** the office is selected, its full details (name, address, working hours, type) are shown in a confirmation card, the fixed city-based shipping fee is derived, and the office_id is stored for submission

#### Scenario: Customer selects a locker
- **WHEN** customer clicks on a locker (type "apt") from the office list
- **THEN** the locker is selected with a note "Ще получите SMS код за отваряне на шкафчето" and the fixed city-based fee is shown

#### Scenario: No offices match search
- **WHEN** customer's city has no offices for the selected courier
- **THEN** a message "Няма намерени офиси за този град" is displayed

#### Scenario: Office list loading state
- **WHEN** the office list request is in flight
- **THEN** a loading skeleton is shown in the office picker area

### Requirement: Structured address form for door delivery (step 5b)
The system SHALL collect a structured address when door delivery is selected: city (pre-filled from step 2, required), postal code (required), street with number (required), building/entrance (optional), apartment/floor (optional). All fields SHALL have Bulgarian labels. The selected city SHALL determine the fixed fee without a courier price request.

#### Scenario: All required door fields filled
- **WHEN** customer fills city, postal code, street, and phone for door delivery
- **THEN** the form is valid, the fixed fee is shown, and order can be submitted

#### Scenario: Missing required door field
- **WHEN** customer leaves the city field empty for door delivery and attempts to submit
- **THEN** inline validation error "Градът е задължителен" appears below the city field

#### Scenario: Optional fields left empty
- **WHEN** customer fills only required fields and leaves building and apartment empty
- **THEN** the form is valid; building and apartment are submitted as null

### Requirement: Delivery and shipping summary in order confirmation
The system SHALL display the selected delivery method, courier, destination (office name or full address), and shipping cost on the order confirmation page after successful checkout.

#### Scenario: Office delivery confirmation display
- **WHEN** order is placed with Speedy office pickup at "Speedy офис София Център" with shipping 4.00€
- **THEN** the confirmation page shows "Доставка: Вземи от офис на Speedy", the office name and address, and "Цена за доставка: 4.00€"

#### Scenario: Door delivery confirmation display
- **WHEN** order is placed with Econt door delivery to "ул. Витоша 100, София 1000" with shipping 4.00€
- **THEN** the confirmation page shows "Доставка: До врата с Econt", the full formatted address, and "Цена за доставка: 4.00€"

#### Scenario: Free shipping confirmation display
- **WHEN** order is placed with free shipping (cart ≥ €50)
- **THEN** the confirmation page shows "Доставка: Безплатна ✓" and shipping cost as 0.00€

## REMOVED Requirements

### Requirement: Courier comparison with approximate prices (step 3)
**Reason**: Fixed customer rates replace approximate and exact courier prices.
**Migration**: Keep courier selection without quote comparison, loading or fallback messaging.
