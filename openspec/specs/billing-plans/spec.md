# billing-plans Specification

## Purpose

Planes, suscripciones y derechos de un tenant de Gestcopy: qué se puede contratar por autoservicio, quién puede facturar, cómo se sincroniza Stripe mediante webhooks verificados y cómo se resuelven las funcionalidades y la capacidad de almacenamiento efectivas.

## Requirements

### Requirement: BIL-01 Planes de autoservicio
Gestcopy SHALL sell only the `basic` plan through self-service Checkout. A Checkout request for `pro` without an offer MUST be rejected with HTTP 403 and code `offer_required`, plan code and billing interval MUST be validated against fixed lists (`basic`/`pro`, `month`), and a client-supplied `tenant_id` MUST be rejected.

#### Scenario: Pro sin oferta
- **WHEN** an owner requests Checkout for `pro` without `offer_id` and `terms_hash`
- **THEN** the request is rejected with HTTP 403 and code `offer_required`

#### Scenario: Tenant enviado por el cliente
- **WHEN** a Checkout request includes `tenant_id`
- **THEN** the request is rejected with HTTP 400

### Requirement: BIL-02 Pro solo mediante oferta del tenant
Gestcopy SHALL start a `pro` Checkout only for a billing offer that an operator granted to the tenant and that is usable in the configured Stripe mode, and only when the owner submits the SHA-256 hash of the terms currently shown. The acceptance MUST be recorded before the Checkout session is created, and a hash that does not match MUST be rejected.

#### Scenario: Términos cambiados
- **WHEN** the owner submits a terms hash that differs from the terms computed now
- **THEN** the request is rejected with HTTP 409 and no Checkout session is created

### Requirement: BIL-03 Facturación solo para el owner
Gestcopy SHALL allow Checkout and customer-portal sessions only to an active owner of the tenant resolved on the server, and a portal request for a tenant without a Stripe customer MUST be answered with HTTP 409.

#### Scenario: Usuario que no es owner
- **WHEN** a member with a role other than owner requests a Checkout or portal session
- **THEN** the request is rejected with HTTP 403

### Requirement: BIL-04 Una suscripción vigente por tenant
Gestcopy SHALL refuse a new Checkout with HTTP 409 while the tenant has a current Stripe subscription (`trialing`, `active` or `past_due`) in the configured mode, a current internal subscription, a subscription pending reconciliation, or a completed Checkout whose subscription is still being confirmed.

#### Scenario: Suscripción vigente
- **WHEN** an owner requests Checkout while the tenant has an `active` Stripe subscription
- **THEN** the request is rejected with HTTP 409 and code `current_subscription_exists`

#### Scenario: Suscripción interna vigente
- **WHEN** an owner requests Checkout while the tenant has a current internal subscription
- **THEN** the request is rejected with HTTP 409 and code `internal_subscription_current`

### Requirement: BIL-05 Nueva suscripción tras cancelar
Gestcopy SHALL allow a tenant to subscribe again once every Stripe subscription recorded since its last completed Checkout has ended, by settling that attempt under the tenant lock. A completed attempt whose subscription was never recorded MUST keep blocking Checkout to avoid a double charge.

#### Scenario: Suscripción cancelada
- **WHEN** all Stripe subscriptions of the tenant recorded after the completed attempt are `canceled`
- **THEN** the attempt becomes `settled` and a new Checkout can be prepared

### Requirement: BIL-06 Webhooks de Stripe verificados
Gestcopy SHALL accept a Stripe webhook only with a valid signature and an event `livemode` equal to the configured Stripe mode, SHALL process each provider event once through a claimed lease, and MUST NOT let an event older than the stored subscription state overwrite it.

#### Scenario: Modo no coincidente
- **WHEN** a signed event arrives whose `livemode` differs from the configured mode
- **THEN** the request is rejected with HTTP 400 before any database write

#### Scenario: Evento antiguo
- **WHEN** an event older than the stored subscription state is synced
- **THEN** the subscription state is not changed

### Requirement: BIL-07 Estados de suscripción explícitos
Gestcopy SHALL map Stripe subscription statuses to local statuses through an explicit table, mapping `incomplete_expired` to `canceled`, and MUST treat an unknown status as unmapped, never as an active subscription.

#### Scenario: Estado desconocido
- **WHEN** a subscription arrives with a status that is not in the table
- **THEN** the mapping returns no local status and the event is not treated as active

### Requirement: BIL-08 Derechos efectivos de un tenant
Gestcopy SHALL resolve a tenant feature from the tenant override when one exists, otherwise from the plan of its most recent subscription in status `active` or `trialing`. The lookup MUST return false for an authenticated caller without an active membership in the tenant, and a feature whose rollout is held MUST stay off.

#### Scenario: Suscripción cancelada
- **WHEN** a tenant has no override for a plan feature and its latest subscription is `canceled`
- **THEN** the feature resolves to false

#### Scenario: Override del tenant
- **WHEN** an override exists for the feature
- **THEN** the override value is used regardless of the plan

### Requirement: BIL-09 Capacidad de almacenamiento explícita
Gestcopy SHALL resolve tenant storage capacity from the plan of the current subscription (`trialing`, `active` or `past_due`), otherwise from the last contracted plan in any status, otherwise 0 bytes. The resolved capacity MUST never be NULL or unlimited.

#### Scenario: Suscripción cancelada
- **WHEN** a tenant's only subscription is `canceled`
- **THEN** the capacity is that of the last contracted plan, with source `last_contracted`

#### Scenario: Sin suscripción
- **WHEN** a tenant has never had a subscription
- **THEN** the capacity is 0 bytes, with source `no_subscription`
