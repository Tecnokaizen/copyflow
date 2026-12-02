# clients Specification

## Purpose

Clientes de una organización de Gestcopy: alta con control de duplicados y dirección opcional, y la importación por lotes CSV/XLSX con revisión, confirmación por bloques y reversión.

## Requirements

### Requirement: CLI-01 Alta de cliente con control de duplicados
Gestcopy SHALL create and update clients through controlled RPCs that run under the caller's role and row level security and reject a client that duplicates an existing one in the tenant with `client_duplicate`.

#### Scenario: Cliente duplicado
- **WHEN** a client matching an existing one is created
- **THEN** the RPC fails with client_duplicate

#### Scenario: Alta correcta
- **WHEN** an authorized member creates a new client
- **THEN** the client is stored in the tenant

### Requirement: CLI-02 Dirección opcional
Gestcopy SHALL store an optional free-text postal address of at most 500 characters on a client. Existing clients without an address MUST remain valid.

#### Scenario: Sin dirección
- **WHEN** a client has no address
- **THEN** it remains valid

#### Scenario: Dirección larga
- **WHEN** the address exceeds 500 characters
- **THEN** the write is rejected

### Requirement: CLI-03 Importación solo para roles de gestión con feature
Gestcopy SHALL allow a client import only to owner, admin or manager members of a tenant with the `clients_import` feature. Import batches and rows MUST live in a private schema with no grants to any API role.

#### Scenario: Rol staff
- **WHEN** a staff member starts an import
- **THEN** the RPC denies access

#### Scenario: Esquema cerrado
- **WHEN** an API role reads import tables directly
- **THEN** access is denied

### Requirement: CLI-04 Límites del fichero importado
Gestcopy SHALL read import files in the browser and reject files above 5 MiB, 10,000 rows, 200 columns, 50 sheets or 1,000 zip entries, and cells above Excel's 32,767 characters. The database MUST enforce the row limits again.

#### Scenario: Demasiadas filas
- **WHEN** a file has more than 10000 rows
- **THEN** the import is rejected before staging

#### Scenario: XLSX hostil
- **WHEN** a small xlsx expands beyond the uncompressed limit
- **THEN** reading stops with an error

### Requirement: CLI-05 Revisión, confirmación por bloques y reversión
Gestcopy SHALL stage rows, apply a duplicate strategy and per-row decisions, commit in chunks of at most 500 rows and finalize with a report. A committed batch MUST be revertible, and a state or row-version conflict MUST be refused.

#### Scenario: Conflicto de versión
- **WHEN** a commit uses a stale batch row version
- **THEN** the RPC fails with row_version_conflict

#### Scenario: Reversión
- **WHEN** a committed batch is reverted
- **THEN** the clients it created are removed
