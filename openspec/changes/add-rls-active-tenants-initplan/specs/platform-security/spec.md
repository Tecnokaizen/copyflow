## ADDED Requirements

### Requirement: SCY-10 Lectura de pedidos y clientes por pertenencia evaluada una vez
Gestcopy SHALL authorize `SELECT` on `orders` and `clients` by the tenants where the user has an active membership in an active tenant, computed once per statement and equivalent to `is_active_tenant_member(tenant_id)`. The helper MUST be `SECURITY DEFINER` with an empty `search_path` and MUST NOT be executable by `anon`. No query MAY use `service_role` to bypass the policy. The change MUST be limited to those two policies and reversible.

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

#### Scenario: Permisos de la función
- **WHEN** the effective privileges of `active_tenant_ids()` are inspected
- **THEN** `EXECUTE` is held only by `authenticated`, `service_role` and `postgres`, the owner is `postgres`, and the function is `SECURITY DEFINER`, `STABLE` with `search_path` empty

#### Scenario: Alcance limitado y reversibilidad
- **WHEN** the change is applied and later rolled back
- **THEN** only `orders_select_member` and `clients_select_member` differ while applied, the write policies keep their full definitions, rolling back restores both policies to `is_tenant_member(tenant_id)` and removes `active_tenant_ids()`, and re-applying yields the same state

#### Scenario: Precondiciones no cumplidas
- **WHEN** a policy is missing, its definition or `USING` expression differs from the expected one (null included), or a function named `active_tenant_ids` already exists in `public`
- **THEN** the migration aborts without leaving any partial change
