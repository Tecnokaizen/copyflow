## ADDED Requirements

### Requirement: TEN-08 Slug inmutable para clientes autenticados
Gestcopy SHALL reject, with SQLSTATE 42501, any update that changes `tenants.slug` when it is issued by an authenticated client, including tenant owners and admins. Updates to other `tenants` columns and updates that leave the slug unchanged MUST keep working.

#### Scenario: Owner intenta cambiar el slug
- **WHEN** an authenticated owner or admin updates `tenants.slug` of their tenant through the API
- **THEN** the update is rejected with SQLSTATE 42501 and the stored slug is unchanged

#### Scenario: Actualización de otra columna
- **WHEN** an authenticated owner or admin updates a `tenants` column other than `slug`, or sets `slug` to its current value
- **THEN** the update succeeds
