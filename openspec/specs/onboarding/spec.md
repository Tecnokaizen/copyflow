# onboarding Specification

## Purpose

Alta de una organización de pago en Gestcopy: solo desde el host de la app, creada inactiva a la espera de pago, con Checkout idempotente y reanudable y activación del tenant únicamente tras una suscripción verificada por webhook.

## Requirements

### Requirement: ONB-01 Onboarding solo desde el host de la app
Gestcopy SHALL accept onboarding requests only from a trusted app host and from an authenticated user. Requests from a tenant host or an untrusted host MUST be refused with HTTP 403, and a request without a session with HTTP 401.

#### Scenario: Host de tenant
- **WHEN** an onboarding request arrives on a tenant host
- **THEN** the request is refused with HTTP 403

#### Scenario: Sin sesión
- **WHEN** an onboarding request arrives on the app host without a session
- **THEN** the request is refused with HTTP 401

### Requirement: ONB-02 Alta pendiente de pago
Gestcopy SHALL create each self-service organization through `create_organization` as a tenant with `active = false` and `provisioning_state = pending_billing`, with the caller as owner, and MUST refuse with HTTP 409 and code `organization_limit_reached` a user who already owns an active organization.

#### Scenario: Alta nueva
- **WHEN** an authenticated user without an owned organization creates one
- **THEN** the tenant is created inactive in state `pending_billing`

#### Scenario: Segunda organización
- **WHEN** a user who already owns an active organization creates another
- **THEN** the request is refused with HTTP 409 and code `organization_limit_reached`

### Requirement: ONB-03 Checkout idempotente y reanudable
Gestcopy SHALL start the onboarding Checkout through a single open attempt per tenant, and SHALL let the owner resume payment of the single pending tenant of their account without sending a tenant identifier. An ambiguous set of pending tenants MUST fail closed with HTTP 409.

#### Scenario: Reanudar el pago
- **WHEN** a user with exactly one pending tenant requests `resume`
- **THEN** a Checkout for that tenant is returned without a client-supplied tenant identifier

#### Scenario: Varios tenants pendientes
- **WHEN** a user has more than one pending tenant and requests `resume`
- **THEN** the request is refused with HTTP 409 and code `ambiguous_pending_tenant`

### Requirement: ONB-04 Activación por webhook verificado
Gestcopy SHALL activate a pending tenant only through the service-only function `activate_tenant_after_billing_v1`, after a verified Stripe sync of a subscription in status `active` or `trialing`, once and idempotently. Any other status MUST NOT activate the tenant.

#### Scenario: Segunda activación
- **WHEN** a tenant that is already active is activated again
- **THEN** the outcome is `already_active` and nothing changes

#### Scenario: Estado no cualificante
- **WHEN** the synced subscription status is `past_due`
- **THEN** the tenant is not activated
