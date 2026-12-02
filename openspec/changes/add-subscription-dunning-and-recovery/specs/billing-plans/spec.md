## ADDED Requirements

### Requirement: BIL-10 Periodo de cortesía por impago
Gestcopy SHALL keep a tenant whose subscription is `past_due` fully accessible, with its plan features and storage capacity unchanged, for a configured grace period counted from the first failed invoice recorded as `past_due_since`. The grace period MUST be defined in a single configuration value and MUST NOT restart when later invoices also fail.

#### Scenario: Primer pago fallido
- **WHEN** a subscription changes from `active` to `past_due` after a failed invoice
- **THEN** `past_due_since` is recorded and the tenant keeps access and plan features

#### Scenario: Otro fallo dentro de la cortesía
- **WHEN** a further invoice fails while the subscription is already `past_due`
- **THEN** `past_due_since` is not changed

### Requirement: BIL-11 Estado restringido y recuperación
Gestcopy SHALL move a tenant to a restricted state once its grace period ends without payment, preserving all its data and read access and blocking creation and edition. A successful payment MUST return the tenant to normal without manual intervention and clear `past_due_since`.

#### Scenario: Cortesía agotada
- **WHEN** the grace period of a `past_due` subscription ends without payment
- **THEN** the tenant is restricted: it can read its data and cannot create or edit orders

#### Scenario: Pago recuperado
- **WHEN** `invoice.paid` is processed for a restricted tenant
- **THEN** the tenant returns to normal access and `past_due_since` is cleared

### Requirement: BIL-12 Reconciliación de suscripciones en solo lectura
Gestcopy SHALL provide a reconciliation that compares, per Stripe mode, the subscriptions in Stripe with the rows of `subscriptions` and reports each difference in status, plan or period, without modifying Stripe or the database. A subscription present on one side only MUST be reported as a difference.

#### Scenario: Estado distinto
- **WHEN** a Stripe subscription is `canceled` and its row is `active`
- **THEN** the report lists the difference and neither side is modified

#### Scenario: Suscripción solo en Stripe
- **WHEN** Stripe holds a subscription with no row in `subscriptions`
- **THEN** the report lists it as missing locally

#### Scenario: Modos mezclados
- **WHEN** the reconciliation of one Stripe mode receives a Stripe object or a row from the other mode
- **THEN** it fails without producing a report and nothing is compared across modes
