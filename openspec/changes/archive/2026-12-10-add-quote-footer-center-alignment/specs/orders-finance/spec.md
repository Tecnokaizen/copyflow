## MODIFIED Requirements

### Requirement: FIN-06 FALTA POR PAGAR destacado y vigencia
Gestcopy SHALL show the outstanding balance on the customer receipt exactly once, as a highlighted block labelled `FALTA POR PAGAR` with a note below it giving the printing date and time of the header in the tenant time zone, and MUST NOT repeat it as a separate row. A fully paid order SHALL show `0,00 €` and an order without total `Sin definir`. The receipt SHALL keep the tenant's branding, footer and label set for the total and paid rows (custom names only with `order_custom_labels`).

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

#### Scenario: Rótulos estándar
- **GIVEN** a tenant without the feature `order_custom_labels`
- **WHEN** a member opens a customer receipt
- **THEN** the total and paid rows are named `Total del pedido` and `Entregado a cuenta` and the balance block is labelled `FALTA POR PAGAR`

#### Scenario: Rótulos personalizados
- **GIVEN** a tenant with the feature `order_custom_labels`, whose names differ from the standard ones
- **WHEN** a member opens a customer receipt
- **THEN** the total and paid rows are named `Total pedido` and `A cuenta`, neither standard name appears, and the balance block is still labelled `FALTA POR PAGAR`

#### Scenario: Hoja de trabajo intacta
- **WHEN** a member opens the work sheet of an order
- **THEN** it keeps showing its three amount rows with their existing labels

#### Scenario: Pie centrado en el resguardo
- **GIVEN** a tenant whose current quote footer has a centered paragraph
- **WHEN** a member opens a customer receipt
- **THEN** the lines of that paragraph are centered, the other footer lines are aligned left, and the amounts block, `FALTA POR PAGAR`, the note and the number of pages are the same as with the footer aligned left

#### Scenario: Pie cambiado después de un resguardo
- **GIVEN** a receipt opened while the footer was aligned left
- **WHEN** the footer is centered and the receipt is opened again
- **THEN** the new receipt uses the current footer with its centered paragraph

#### Scenario: Pie sin alineación
- **GIVEN** a tenant whose footer has no centered paragraph
- **WHEN** a member opens a customer receipt
- **THEN** every footer line is aligned left as before this change
