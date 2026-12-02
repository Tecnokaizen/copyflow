## ADDED Requirements

### Requirement: FIN-05 Importes del resguardo leídos al generarlo
Gestcopy SHALL print on the customer receipt the order total, the amount paid on account as the sum of non-voided payments, and the outstanding balance as total minus that sum, as computed by the database with exact two-decimal arithmetic and without recalculating or rounding them in the application. Every generation or reprint MUST read the amounts again from the payments recorded at that moment and MUST NOT be cached.

#### Scenario: Caso SUR4
- **GIVEN** an order with total 643.72 and one non-voided payment of 540.87
- **WHEN** a member opens its customer receipt
- **THEN** the receipt shows total 643,72 €, paid on account 540,87 € and outstanding balance 102,85 €

#### Scenario: Cobro registrado después de la primera impresión
- **GIVEN** a receipt generated when the order had no payments
- **WHEN** a payment is recorded and the receipt is opened again
- **THEN** the new receipt shows the payment and the reduced balance

#### Scenario: Cobro anulado
- **GIVEN** an order with one valid payment and one voided payment
- **WHEN** a member opens its customer receipt
- **THEN** only the valid payment counts towards paid on account and balance

#### Scenario: Importes con miles
- **GIVEN** an order with total 1234.56 and no payments
- **WHEN** a member opens its customer receipt
- **THEN** the receipt shows `1.234,56 €` as total and as outstanding balance and `0,00 €` as paid on account

### Requirement: FIN-06 FALTA POR PAGAR destacado y vigencia
Gestcopy SHALL show the outstanding balance on the customer receipt exactly once, as a highlighted block labelled `FALTA POR PAGAR`, and below it a note giving the date and time of printing in the tenant time zone, equal to the printing date and time of the receipt header. It MUST NOT repeat the balance as a separate amount row. A fully paid order SHALL show `0,00 €` and an order without total SHALL show `Sin definir`. Branding, footer and amount labels of the tenant SHALL be kept.

#### Scenario: Saldo una sola vez
- **WHEN** a member opens the receipt of an order with an outstanding balance
- **THEN** the text `FALTA POR PAGAR` and the balance appear once and no other row repeats the balance

#### Scenario: Fecha y hora de vigencia
- **WHEN** a receipt is generated at a given moment
- **THEN** the note below the highlighted block shows that date and time in the tenant time zone, equal to those of the header

#### Scenario: Pagado del todo
- **GIVEN** an order whose non-voided payments equal its total
- **WHEN** a member opens its customer receipt
- **THEN** the highlighted block shows `0,00 €`

#### Scenario: Sin total
- **GIVEN** an order without total
- **WHEN** a member opens its customer receipt
- **THEN** total and highlighted balance show `Sin definir`

#### Scenario: Rótulos personalizados
- **GIVEN** a tenant with the feature `order_custom_labels`
- **WHEN** a member opens a customer receipt
- **THEN** total and paid rows use that tenant's labels and the balance block is still labelled `FALTA POR PAGAR`

#### Scenario: Hoja de trabajo intacta
- **WHEN** a member opens the work sheet of an order
- **THEN** it keeps showing its three amount rows with their existing labels

### Requirement: FIN-07 Sin resguardo con importes no fiables
Gestcopy MUST NOT generate a customer receipt when the amounts cannot be read, when the raw response of the database is not a successful answer with well-formed two-decimal amounts, or when the balance is negative or differs from total minus paid on account compared in whole cents, and SHALL answer HTTP 503 with a minimal HTML page offering a retry and no PDF instead. An order that does not exist in the session tenant MUST keep answering 404.

#### Scenario: Lectura de importes fallida
- **WHEN** the amounts of the order cannot be read while generating the receipt
- **THEN** the request is answered with HTTP 503 and no PDF is produced

#### Scenario: Importes incoherentes
- **GIVEN** amounts where the balance differs from total minus paid on account
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no PDF is produced

#### Scenario: Importe malformado
- **GIVEN** a response in which an amount is not a two-decimal number
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and the malformed amount is not shown as a dash or as `Sin definir`

#### Scenario: Página de reintento
- **WHEN** the receipt answers HTTP 503 because of the amounts
- **THEN** the body is an HTML page with a retry message and a link to the same address, and it is not cached

#### Scenario: Pedido de otro tenant
- **GIVEN** an order that belongs to another tenant
- **WHEN** a member requests its receipt
- **THEN** the request is answered with HTTP 404 and the amounts are not read
