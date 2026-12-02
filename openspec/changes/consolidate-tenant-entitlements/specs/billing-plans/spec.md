## ADDED Requirements

### Requirement: BIL-13 Lectura única de derechos efectivos
Gestcopy SHALL expose one server-side read that returns, for a tenant, its access state, current plan, every feature with its enabled value and source (`override`, `plan`, `held` or `none`), and its storage capacity with source. It MUST apply the rules of BIL-08 and BIL-09 and return nothing to a caller without an active membership in the tenant.

#### Scenario: Fuente del derecho
- **WHEN** a tenant has an override for a feature and a plan that also includes it
- **THEN** the read reports the override value with source `override`

#### Scenario: Función retenida
- **WHEN** a plan includes a feature whose rollout is held
- **THEN** the read reports it disabled with source `held`

#### Scenario: Sin membresía
- **WHEN** a caller without an active membership requests the entitlements
- **THEN** the read returns no data

### Requirement: BIL-14 Un solo punto de consumo
Gestcopy SHALL read tenant entitlements in application code only through the shared entitlements module. A CI test MUST fail when application code outside that module calls `tenant_has_feature` or `resolve_tenant_storage_capacity_v1` directly.

#### Scenario: Llamada directa
- **WHEN** a route calls the `tenant_has_feature` RPC outside the shared module
- **THEN** the CI test fails and names the file

### Requirement: BIL-15 Lectura no disponible distinguible
Gestcopy SHALL treat an error of the entitlements read as not entitled for every feature and MUST report it as unavailable, distinct from a plan that does not include the feature. A route that depends on the read SHALL answer 503 for an unavailable read and 403 for a missing entitlement.

#### Scenario: Base de datos no disponible
- **WHEN** the entitlements read fails with a database error
- **THEN** no feature is enabled and the route answers 503

#### Scenario: Plan sin la función
- **WHEN** the read succeeds and the feature is not included
- **THEN** the route answers 403
