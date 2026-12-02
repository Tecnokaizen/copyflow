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
