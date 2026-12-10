# orders-finance Specification

## Purpose

Dinero de un pedido en Gestcopy: total, entregas a cuenta idempotentes, justificantes de cobro y seguimiento de la factura, con la invariante de que lo cobrado nunca supera el total y sin emisión de facturas.

## Requirements

### Requirement: FIN-01 Cobrado nunca superior al total
Gestcopy SHALL keep the sum of non-voided payments of an order at or below its total. A total change below the amount already collected MUST be rejected with code `total_below_paid`, and a payment that would exceed the total MUST be rejected with code `payment_exceeds_total`.

#### Scenario: Total inferior a lo cobrado
- **WHEN** a member sets a total lower than the sum of non-voided payments
- **THEN** the change is rejected with code `total_below_paid` and the total is unchanged

#### Scenario: Cobro superior al total
- **WHEN** a member records a payment that makes the collected amount exceed the total
- **THEN** the payment is rejected with code `payment_exceeds_total`

### Requirement: FIN-02 Entregas a cuenta idempotentes
Gestcopy SHALL record a payment only with an amount greater than zero and at most two decimals, a method among `cash`, `card`, `bizum`, `transfer` and `other`, and a defined order total. A repeated idempotency key for the same tenant and order SHALL replay an identical payment and MUST be rejected with code `idempotency_mismatch` when the data differs.

#### Scenario: Reintento idéntico
- **WHEN** the same payment is submitted again with the same idempotency key, amount, date and method
- **THEN** the original payment is returned and no second payment is created

#### Scenario: Reintento con datos distintos
- **WHEN** a payment is submitted with an existing idempotency key but a different amount
- **THEN** it is rejected with code `idempotency_mismatch`

#### Scenario: Total sin definir
- **WHEN** a payment is recorded on an order whose total is undefined
- **THEN** it is rejected with code `total_undefined`

### Requirement: FIN-03 Justificante de cobro
Gestcopy SHALL accept a payment receipt only when it is a file of the same tenant and order that is ready and not deleted, and MUST reject any other with code `invalid_receipt`. The method and the receipt of a recorded payment SHALL be immutable, and a file used as receipt MUST NOT be deleted.

#### Scenario: Justificante de otro pedido
- **WHEN** a payment references a file that belongs to a different order
- **THEN** it is rejected with code `invalid_receipt`

#### Scenario: Borrado de un justificante
- **WHEN** a member deletes a file that is the receipt of a payment
- **THEN** the deletion is rejected with code `payment_receipt_protected`

### Requirement: FIN-04 Seguimiento de factura
Gestcopy SHALL track invoice status per order with `invoice_required` and `invoice_delivered`, SHALL store `invoice_delivered` as not applicable when an invoice is not required, and MUST reject `invoice_delivered` true without `invoice_required` true. Gestcopy MUST NOT issue invoices.

#### Scenario: Entregada sin requerida
- **WHEN** a member sets `invoice_delivered` true while `invoice_required` is not true
- **THEN** the change is rejected with SQLSTATE 22023

#### Scenario: Factura no requerida
- **WHEN** a member sets `invoice_required` to false
- **THEN** `invoice_delivered` is stored as not applicable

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

### Requirement: FIN-07 Sin resguardo con importes no fiables
Gestcopy MUST NOT generate a customer receipt when the amounts cannot be read or are not reliable as defined in FIN-08, and SHALL answer HTTP 503 with a minimal HTML page offering a retry and no PDF instead. An order that does not exist in the session tenant MUST keep answering 404 without reading its amounts.

#### Scenario: Lectura de importes fallida
- **WHEN** the amounts of the order cannot be read while generating the receipt
- **THEN** the request is answered with HTTP 503 and no PDF is produced

#### Scenario: Página de reintento
- **WHEN** the receipt answers HTTP 503 because of the amounts
- **THEN** the body is an HTML page with a retry message and a link to the same address, and it is not cached

#### Scenario: Pedido de otro tenant
- **GIVEN** an order that belongs to another tenant
- **WHEN** a member requests its receipt
- **THEN** the request is answered with HTTP 404 and the amounts are not read

### Requirement: FIN-08 Respuesta de importes completa y coherente
Gestcopy SHALL accept the raw answer of the database for a receipt only if it reports success and contains the fields total_amount, paid_amount and pending_amount, treating a missing field as an error and never as null. The paid amount and any non-null total or balance MUST be non-negative two-decimal amounts; total and balance MUST be null together only when the order has no total; otherwise the balance MUST equal total minus paid on account in whole cents.

#### Scenario: Respuesta sin éxito
- **GIVEN** a raw answer that does not report success
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no PDF is produced

#### Scenario: Falta total_amount
- **GIVEN** a raw answer without the field `total_amount`
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and the order is not shown as having no total

#### Scenario: Falta paid_amount
- **GIVEN** a raw answer without the field `paid_amount`
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no paid amount of `0,00 €` is shown

#### Scenario: Falta pending_amount
- **GIVEN** a raw answer without the field `pending_amount`
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no balance is shown

#### Scenario: Total nulo legítimo
- **GIVEN** a raw answer with the three fields present, `total_amount` and `pending_amount` null and `paid_amount` `0.00`
- **WHEN** the receipt is generated
- **THEN** the receipt is produced showing `Sin definir` as total and as balance

#### Scenario: Saldo con total nulo
- **GIVEN** a raw answer with `total_amount` null and a non-null `pending_amount`
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no PDF is produced

#### Scenario: Cobrado nulo
- **GIVEN** a raw answer with `paid_amount` null
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no PDF is produced

#### Scenario: Importe malformado
- **GIVEN** a response in which an amount is not a two-decimal number
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and the malformed amount is not shown as a dash or as `Sin definir`

#### Scenario: Saldo negativo
- **GIVEN** a raw answer whose balance is negative
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no PDF is produced

#### Scenario: Importes incoherentes
- **GIVEN** amounts where the balance differs from total minus paid on account in whole cents
- **WHEN** the receipt is generated
- **THEN** the request is answered with HTTP 503 and no PDF is produced
