## ADDED Requirements

### Requirement: BIL-10 Periodo de cortesía por impago
Gestcopy SHALL keep a tenant whose subscription is `past_due` fully accessible, with plan features and storage unchanged, for a grace period of 7 days by default, read from one configuration value and counted from the first failed payment recorded as `past_due_since`. Repeated, out-of-order or stale events and new payment attempts MUST NOT restart the period.

#### Scenario: Primer pago fallido
- **WHEN** a subscription changes from `active` to `past_due` after a failed invoice
- **THEN** `past_due_since` is recorded with the event time and the tenant keeps access and plan features

#### Scenario: Nuevo intento de cobro fallido
- **WHEN** Stripe retries the payment and it fails again while the subscription is already `past_due`
- **THEN** `past_due_since` is not changed and the grace end stays the same

#### Scenario: Evento repetido
- **WHEN** the same Stripe event is delivered twice
- **THEN** it is processed once and `past_due_since` is not changed

#### Scenario: Evento desordenado
- **WHEN** an event older than the last one applied to the subscription arrives
- **THEN** it is ignored as stale and neither the status nor `past_due_since` change

#### Scenario: Cortesía configurable
- **WHEN** the configured grace period is changed
- **THEN** the grace end of every open episode is recomputed from its unchanged `past_due_since`

### Requirement: BIL-11 Acceso restringido y recuperación automática
Gestcopy SHALL restrict a tenant whose grace period ended without payment: it keeps read access to all its data, billing, service recovery and authorized data export, and cannot create or edit operational data. No data is deleted. A successful payment MUST restore normal access without manual action and clear `past_due_since`. While the enforcement flag is off the state is computed but not enforced.

#### Scenario: Cortesía agotada
- **WHEN** the grace period of a `past_due` subscription ends without payment and enforcement is on
- **THEN** the tenant reads its data, opens billing and exports authorized data, and cannot create or edit orders

#### Scenario: Pago recuperado
- **WHEN** `invoice.paid` is processed for a restricted tenant
- **THEN** the subscription returns to `active`, `past_due_since` is cleared and access is normal

#### Scenario: Bandera desactivada
- **WHEN** the grace period ends while the enforcement flag is off
- **THEN** the access state is reported as restricted and nothing is blocked

### Requirement: BIL-12 Reconciliación de suscripciones en solo lectura
Gestcopy SHALL provide a reconciliation that compares, per Stripe mode, the subscriptions in Stripe with the rows of `subscriptions` and reports each difference in status, plan or period, without modifying Stripe or the database. A subscription present on one side only MUST be reported as a difference.

#### Scenario: Estado distinto
- **WHEN** a Stripe subscription is `canceled` and its row is `active`
- **THEN** the report lists the difference and neither side is modified

#### Scenario: Suscripción solo en Stripe
- **WHEN** Stripe holds a subscription with no row in `subscriptions`
- **THEN** the report lists it as missing locally

### Requirement: BIL-17 Estado de acceso por estado de suscripción
Gestcopy SHALL derive the billing access state from the tenant's subscriptions: a current `active` or `trialing` row, or a current non-Stripe row, is normal; `past_due` is grace until its end, then restricted; `unpaid`, `paused` and a `canceled` latest row are restricted; `incomplete` defers to the onboarding gate; a tenant without subscriptions is normal. The state MUST NOT be stored.

#### Scenario: Reintentos agotados
- **WHEN** Stripe marks the subscription `unpaid`
- **THEN** the tenant is restricted without waiting for the grace end and `past_due_since` is kept

#### Scenario: Suscripción cancelada o pausada
- **WHEN** the latest subscription of a tenant is `canceled` or `paused` and none is current
- **THEN** the tenant is restricted and keeps read, billing, recovery and export

#### Scenario: Suscripción interna vigente
- **WHEN** a tenant has a current non-Stripe subscription such as an internal or pilot plan
- **THEN** the access state is normal regardless of older Stripe rows

#### Scenario: Primer pago pendiente
- **WHEN** the only subscription of a tenant is `incomplete`
- **THEN** the billing access state is normal and access is governed by the onboarding gate

### Requirement: BIL-18 Avisos de impago idempotentes
Gestcopy SHALL email the tenant owner once per impago episode when the subscription becomes `past_due`, once before the restriction takes effect, and once when service is restored. Each notice MUST be recorded with a key of subscription, kind and episode before sending, so retries, repeated events and concurrent runs never send it twice. Notices follow the enforcement flag.

#### Scenario: Aviso de impago
- **WHEN** a subscription enters `past_due` with enforcement on
- **THEN** the owner receives one impago notice for that episode

#### Scenario: Aviso repetido
- **WHEN** the impago notice of an episode is already recorded and the event or job runs again
- **THEN** no second notice is sent

#### Scenario: Aviso previo a la restricción
- **WHEN** the configured notice window before the grace end is reached
- **THEN** the owner receives one notice stating the restriction date

#### Scenario: Aviso de recuperación
- **WHEN** a restricted or grace subscription returns to `active` after an impago notice
- **THEN** the owner receives one service restored notice for that episode

### Requirement: BIL-19 Entradas públicas suspendidas durante la restricción
Gestcopy SHALL reject, while a tenant is restricted and enforcement is on, new operational entries from Kiosk and from public entry channels, answering that the service is temporarily unavailable, and MUST preserve every existing order, client and file. Entries resume automatically when access returns to normal.

#### Scenario: Pedido desde Kiosk
- **WHEN** a Kiosk order is submitted for a restricted tenant
- **THEN** it is rejected as temporarily unavailable and no order is created

#### Scenario: Servicio recuperado
- **WHEN** the tenant returns to normal access
- **THEN** Kiosk and public entries accept new orders again
