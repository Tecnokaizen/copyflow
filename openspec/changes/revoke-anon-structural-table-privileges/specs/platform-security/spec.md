## MODIFIED Requirements

### Requirement: SCY-02 Sin acceso directo anónimo a relaciones
Gestcopy SHALL NOT grant the `anon` role SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER or MAINTAIN on any table, view or materialized view of the `public` schema. Unauthenticated access MUST go through the allowlisted RPCs of SCY-03.

#### Scenario: Privilegio anónimo directo
- **WHEN** `anon` holds any of those eight privileges on a public relation
- **THEN** the invariants suite fails and lists the relation and privilege

## ADDED Requirements

### Requirement: SCY-08 Privilegios por defecto cerrados para anon
Gestcopy SHALL keep the default privileges of the `postgres` role in the `public` schema free of REFERENCES, TRIGGER and MAINTAIN for `anon`, so that a table created by a migration is born without them.

#### Scenario: Tabla nueva
- **WHEN** a migration creates a table in `public` as `postgres`
- **THEN** `anon` holds no privilege on it

#### Scenario: Privilegio por defecto reintroducido
- **WHEN** the default privileges of `postgres` in `public` grant any of those three privileges to `anon`
- **THEN** the invariants suite fails
