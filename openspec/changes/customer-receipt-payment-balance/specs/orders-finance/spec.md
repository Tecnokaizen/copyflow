## ADDED Requirements

### Requirement: FIN-05 Falta por pagar destacado en el resguardo
Gestcopy SHALL print on the customer receipt the order total, the amount handed over on account and the outstanding amount, and SHALL label the outstanding amount FALTA POR PAGAR, highlighted and shown once, calculated when the receipt is generated from the order's non-voided payments with cent precision, and shown as 0,00 € when the order is fully paid.

#### Scenario: Caso con saldo
- **WHEN** an order of 643,72 € with one payment of 540,87 € is printed
- **THEN** the receipt shows total 643,72 €, on account 540,87 € and FALTA POR PAGAR 102,85 €

#### Scenario: Pedido abonado
- **WHEN** an order whose payments equal its total is printed
- **THEN** FALTA POR PAGAR shows 0,00 €

#### Scenario: Cobro anulado
- **WHEN** an order has a voided payment
- **THEN** the voided amount is not counted as paid

#### Scenario: Rótulos personalizados
- **WHEN** the tenant uses custom labels for the amounts
- **THEN** the outstanding amount is still labelled FALTA POR PAGAR and total and on account keep their custom labels

### Requirement: FIN-06 Importes con fecha de cálculo
Gestcopy SHALL recalculate the amounts of the customer receipt on every generation, reprints included, and SHALL print the date and time, in the tenant's time zone, at which they were calculated, so that an older copy can be told from an updated one.

#### Scenario: Reimpresión tras un cobro
- **WHEN** a payment is registered after a receipt was printed and the receipt is printed again
- **THEN** the new receipt reflects the payment and carries a later calculation time

#### Scenario: Hora de cálculo
- **WHEN** a receipt is generated
- **THEN** it states the date and time of the calculation in the tenant's time zone

### Requirement: FIN-07 Importes no legibles o incoherentes
Gestcopy MUST NOT deliver a customer receipt when the order's amounts cannot be read or are inconsistent, because collected exceeds a defined total or the outstanding amount is negative, and SHALL answer HTTP 503 with a retryable message instead of a document with missing amounts.

#### Scenario: Lectura caída
- **WHEN** the collection read fails while the receipt is generated
- **THEN** the route answers 503 and no PDF is returned

#### Scenario: Importes incoherentes
- **WHEN** the collected amount exceeds the defined total
- **THEN** the route answers 503 and no PDF is returned

#### Scenario: Total sin definir
- **WHEN** the order has no total
- **THEN** the receipt shows the total as undefined and does not show FALTA POR PAGAR
