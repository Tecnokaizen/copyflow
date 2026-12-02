# platform-tenancy Specification

## Purpose

Define cómo Gestcopy identifica el tenant de cada petición: solo desde un host de confianza derivado en servidor, con fallo cerrado ante hosts desconocidos, tenants inactivos o identificadores aportados por el cliente, y con slugs únicos y bien formados. Es la base del aislamiento multi-tenant de la arquitectura 1 core, 1 deployment, 1 Supabase y N tenants.

## Requirements

### Requirement: TEN-01 Host de confianza
Gestcopy SHALL derive the tenant only from a trusted request host: `Host` valid, any `X-Forwarded-Host` identical to it outside local development, only the default web ports, and a hostname under an authorized base domain. Any other host, including custom domains, MUST be classified as untrusted and never downgraded to the app host.

#### Scenario: Cabecera reenviada incoherente
- **WHEN** a request arrives with `X-Forwarded-Host` different from `Host` outside local development
- **THEN** the host is classified as untrusted with reason `forwarded_host_mismatch`

#### Scenario: Dominio desconocido o propio
- **WHEN** a request arrives for a syntactically valid hostname outside the authorized base domains
- **THEN** the host is classified as untrusted with reason `unauthorized_host`

### Requirement: TEN-02 Forma de los hosts autorizados
Gestcopy SHALL authorize only the app base domain as the app host and `{slug}.{base}` with a single label that matches the slug pattern as a tenant host. The reserved label `app`, nested labels and invalid slugs MUST NOT be authorized, and the Preview base domain and `localhost` MUST be honored only in Preview and local development respectively.

#### Scenario: Subdominio de tenant válido
- **WHEN** the host is `demo.<base>` and `demo` matches the slug pattern
- **THEN** the host is classified as a tenant host with slug `demo`

#### Scenario: Subdominio anidado
- **WHEN** the host is `a.b.<base>`
- **THEN** the host is not authorized

### Requirement: TEN-03 Host gate fail-closed en el proxy
Gestcopy SHALL reject at the proxy, before any session or tenant work, every request whose host is untrusted, except an explicit list of exact paths that authenticate by other means. The exemption list MUST contain exact paths only, with no prefixes or wildcards.

#### Scenario: Host no confiable
- **WHEN** a request to an application page arrives from an untrusted host
- **THEN** the proxy returns the untrusted-host response and does not refresh the session

#### Scenario: Ruta exenta
- **WHEN** a request to `/api/webhooks/stripe` arrives from an untrusted host
- **THEN** the proxy does not apply the host gate and the route authenticates by its own signature check

### Requirement: TEN-04 Contexto de tenant solo con tenant activo
Gestcopy SHALL resolve the application tenant context only for a trusted tenant host whose tenant has `active = true`. The tenant active flag MUST stay independent of the subscription status.

#### Scenario: Tenant inactivo
- **WHEN** a trusted tenant host resolves to a tenant with `active = false`
- **THEN** the current tenant context is null and tenant data is not served

### Requirement: TEN-05 Página de tenant inactivo
Gestcopy SHALL redirect a request for an inactive tenant to `/tenant-inactive` with reason `pending_billing` when the tenant is awaiting payment and `administratively_disabled` otherwise, leaving API, auth, Kiosk, invitation and help paths exempt.

#### Scenario: Tenant pendiente de pago
- **WHEN** a signed-in member request reaches an application page of a tenant with `active = false` and `provisioning_state = pending_billing`
- **THEN** the proxy redirects to `/tenant-inactive?reason=pending_billing`

### Requirement: TEN-06 Slug único y con formato válido
Gestcopy SHALL store one slug per tenant, unique across the platform and matching `^[a-z0-9]+(?:-[a-z0-9]+)*$`, enforced by database constraints, and self-service tenant creation (`create_organization`) MUST reject the reserved slugs `app`, `www`, `api`, `admin`, `auth`, `dashboard` and `demo`.

#### Scenario: Slug reservado
- **WHEN** a tenant is created through `create_organization` with slug `admin`
- **THEN** the creation is rejected with an invalid-value error

#### Scenario: Slug duplicado
- **WHEN** a tenant is created with a slug that already exists
- **THEN** the creation is rejected with a slug-already-exists error

### Requirement: TEN-07 Tenant nunca aportado por el cliente
Gestcopy SHALL obtain the tenant of every API request from the trusted host on the server and MUST NOT accept a client-supplied tenant identifier as authoritative. A release gate test SHALL fail when an API route does not call a recognized access guard.

#### Scenario: Ruta sin guard
- **WHEN** a new API route handler does not call a recognized guard and is not on the public exceptions list
- **THEN** the release gate test fails
