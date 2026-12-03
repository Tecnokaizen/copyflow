## ADDED Requirements

### Requirement: SCY-10 Lectura de pedidos y clientes por pertenencia evaluada una vez
Gestcopy SHALL authorize `SELECT` on `orders` and `clients` through a membership set computed once per statement, containing exactly the tenants where the current user has an active membership and the tenant is active. The result MUST be equivalent to `is_active_tenant_member(tenant_id)` for every row and every user, and the helper MUST be `SECURITY DEFINER` with an empty `search_path` and MUST NOT be executable by `anon`. No query MAY use `service_role` to bypass this policy.

#### Scenario: Miembro activo
- **WHEN** a user with an active membership in an active tenant reads orders or clients
- **THEN** only rows of that tenant are returned

#### Scenario: Membresía inactiva o tenant inactivo
- **WHEN** the membership is inactive, or the tenant has `active = false`
- **THEN** no rows of that tenant are returned

#### Scenario: Sin membresía o sin sesión
- **WHEN** the user has no membership, or there is no authenticated user
- **THEN** no rows are returned

#### Scenario: Usuario en varios tenants
- **WHEN** a user belongs to several tenants with mixed active and inactive memberships
- **THEN** rows are returned only for the tenants with an active membership in an active tenant

#### Scenario: Una evaluación por sentencia
- **WHEN** a search statement scans many rows of `orders`
- **THEN** the membership helper is evaluated once for the statement and not once per scanned row
