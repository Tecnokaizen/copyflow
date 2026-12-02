## ADDED Requirements

### Requirement: TEN-08 Slug inmutable salvo excepción administrativa trazable
Gestcopy SHALL reject, with SQLSTATE 42501, any change to `tenants.slug` made through ordinary operations, including those of owners, admins and service-role routes. A slug SHALL change only through an operator procedure that requires an authorization reference and a reason, is executable only by the service role, and records an append-only audit entry.

#### Scenario: Owner intenta cambiar el slug
- **WHEN** an authenticated owner or admin updates `tenants.slug` of their tenant through the API
- **THEN** the update is rejected with SQLSTATE 42501 and the stored slug is unchanged

#### Scenario: Actualización directa con service role
- **WHEN** a service-role route updates `tenants.slug` directly instead of using the operator procedure
- **THEN** the update is rejected with SQLSTATE 42501

#### Scenario: Actualización de otra columna
- **WHEN** an authenticated owner or admin updates a `tenants` column other than `slug`, or sets `slug` to its current value
- **THEN** the update succeeds

#### Scenario: Excepción autorizada
- **WHEN** the service role calls the operator procedure with a valid new slug, an authorization reference and a reason
- **THEN** the slug changes and an audit entry records the old slug, the new slug, the reference and the reason

#### Scenario: Excepción sin autorización
- **WHEN** the operator procedure is called without an authorization reference or from a client role
- **THEN** the call is rejected and the slug is unchanged
