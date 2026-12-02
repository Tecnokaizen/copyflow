# platform-security Specification

## Purpose

Invariantes de seguridad que protegen a todos los tenants de Gestcopy: RLS en cada tabla pública, superficie anónima reducida a cuatro RPC, funciones privilegiadas con search_path fijo, esquemas privados cerrados y rutas API con guarda. Se comprueban en cada Release gate y en el catálogo de Production.

## Requirements

### Requirement: SCY-01 RLS en toda tabla pública
Gestcopy SHALL keep row level security enabled on every table and partitioned table of the `public` schema. A database that contains a public table without RLS MUST fail the release gate.

#### Scenario: Tabla sin RLS
- **WHEN** a migration leaves a public table without row level security
- **THEN** the security invariants suite fails and lists the table

#### Scenario: Catálogo conforme
- **WHEN** every public table has RLS enabled
- **THEN** the invariants suite continues to the next check

### Requirement: SCY-02 Sin acceso directo anónimo a relaciones
Gestcopy SHALL NOT grant the `anon` role SELECT, INSERT, UPDATE, DELETE or TRUNCATE on any table, view or materialized view of the `public` schema. Unauthenticated access MUST go through the allowlisted RPCs of SCY-03.

#### Scenario: Privilegio anónimo directo
- **WHEN** `anon` holds any of those five privileges on a public relation
- **THEN** the invariants suite fails and lists the relation and privilege

### Requirement: SCY-03 RPC anónimas por allowlist
Gestcopy SHALL allow `anon` to execute only the SECURITY DEFINER functions `preview_tenant_invitation`, `kiosk_bootstrap`, `admit_kiosk_request` and `submit_kiosk_order` in the `public` schema. Any other such function executable by `anon` MUST fail the release gate.

#### Scenario: Nueva función definer expuesta
- **WHEN** a SECURITY DEFINER function outside the allowlist is executable by `anon`
- **THEN** the invariants suite fails and names the function signature

### Requirement: SCY-04 Authenticated sin TRUNCATE
Gestcopy SHALL NOT grant the `authenticated` role TRUNCATE on any table of the `public` schema, because row level security does not restrict it.

#### Scenario: TRUNCATE concedido
- **WHEN** `authenticated` holds TRUNCATE on a public table
- **THEN** the invariants suite fails and lists the table

### Requirement: SCY-05 SECURITY DEFINER con search_path fijo
Gestcopy SHALL pin `search_path` on every SECURITY DEFINER function in `public`, `files_private`, `kiosk_private`, `imports_private` and `billing_private`. The migration guard MUST reject a new migration that defines one without it, and this rule cannot be waived.

#### Scenario: Definer sin search_path
- **WHEN** a migration defines a SECURITY DEFINER function without a `search_path` setting
- **THEN** the migration guard blocks it and the catalog check fails

### Requirement: SCY-06 Esquemas privados cerrados
Gestcopy SHALL NOT grant USAGE on `files_private`, `kiosk_private`, `imports_private` or `billing_private` to `anon`, `authenticated`, `service_role` or `authenticator`.

#### Scenario: USAGE sobre esquema privado
- **WHEN** any API role holds USAGE on a private schema
- **THEN** the invariants suite fails and lists schema and role

### Requirement: SCY-07 Guardas en rutas API y cliente service_role acotado
Gestcopy SHALL require each route under `app/api` to call a session, tenant, cron-secret or Stripe-signature guard, or to be a justified exception. The service_role client MUST be constructed only by allowlisted routes and never imported by client components.

#### Scenario: Ruta sin guarda
- **WHEN** a route has no guard and no justified exception entry
- **THEN** the route-guard test fails and lists the route

#### Scenario: Cliente service_role fuera de la allowlist
- **WHEN** a route outside the allowlist references the admin client
- **THEN** the route-guard test fails
