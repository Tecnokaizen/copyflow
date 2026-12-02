# catalogs-settings Specification

## Purpose

Catálogos operativos y ajustes de una organización de Gestcopy: servicios, estados de pedido, canales de entrada y tiendas con identidad inmutable, un único estado inicial y escritura reservada a roles de gestión.

## Requirements

### Requirement: CAT-01 Escritura de catálogos por roles de gestión
Gestcopy SHALL allow changing tenant catalogs and stores only to owner, admin or manager roles. Staff, viewer and anonymous callers MUST be denied, and the order status settings API MUST also require its feature flag.

#### Scenario: Rol staff
- **WHEN** a staff member changes a catalog
- **THEN** the change is denied

#### Scenario: Rol manager
- **WHEN** a manager changes a catalog
- **THEN** the change is accepted

### Requirement: CAT-02 Identidad inmutable de los catálogos
Gestcopy SHALL keep `tenant_id` immutable on every operational catalog and `code` immutable on catalogs that have one. An update that changes either MUST fail, including requests sent directly to PostgREST.

#### Scenario: Cambio de tenant
- **WHEN** a write changes the tenant_id of a catalog row
- **THEN** the database rejects it

#### Scenario: Cambio de código
- **WHEN** a write changes the code of a catalog row
- **THEN** the database rejects it

### Requirement: CAT-03 Un único estado inicial activo
Gestcopy SHALL keep exactly one active initial order status per tenant. A status MUST NOT be created as initial, MUST NOT keep the initial flag while inactive, and the initial status MUST change only through the dedicated atomic RPC.

#### Scenario: Crear como inicial
- **WHEN** a status is created with the initial flag
- **THEN** the flag is not kept

#### Scenario: Cambio de inicial
- **WHEN** the dedicated RPC sets another status as initial
- **THEN** the previous initial status loses the flag in the same transaction

### Requirement: CAT-04 Banderas semánticas de estado excluyentes
Gestcopy SHALL keep the semantic flags of an order status (ready, closed, cancelled) mutually exclusive, and MUST resolve behaviors that depend on them by flag, never by status name.

#### Scenario: Dos banderas
- **WHEN** a status is saved with ready and closed set
- **THEN** the database rejects it

#### Scenario: Resolución por bandera
- **WHEN** a tenant renames its ready status
- **THEN** the behavior that depends on ready still applies

### Requirement: CAT-05 Canal de entrada kiosk reservado
Gestcopy SHALL reserve the entry channel code `kiosk` for dedicated Kiosk paths. An authenticated session MUST NOT create or change that channel, and no session setting MUST open a bypass.

#### Scenario: Crear canal kiosk
- **WHEN** an authenticated owner creates a channel with code kiosk
- **THEN** the database rejects it

#### Scenario: GUC de bypass
- **WHEN** a session sets a custom bypass setting
- **THEN** the guard still rejects the change

### Requirement: CAT-06 Ajustes de organización por rol
Gestcopy SHALL restrict the quick order layout to the owner, and SHALL expose organization, logo, order detail view and file settings only to members allowed by their own routes. Each setting MUST be tenant-scoped.

#### Scenario: Layout por no owner
- **WHEN** an admin changes the quick order layout
- **THEN** the API denies the change

#### Scenario: Layout válido
- **WHEN** the owner saves a layout with every field placed
- **THEN** the layout is stored for the tenant
