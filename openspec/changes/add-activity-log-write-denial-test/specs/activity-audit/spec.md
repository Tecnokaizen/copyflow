## MODIFIED Requirements

### Requirement: ACT-01 Registro alimentado solo por triggers
Gestcopy SHALL write activity rows only from database triggers and RPCs running as the owner role. Authenticated and anonymous roles MUST NOT be able to insert, update or delete activity rows, and a CI suite MUST assert each denial.

#### Scenario: Escritura directa
- **WHEN** an authenticated session inserts an activity row
- **THEN** the database denies it

#### Scenario: Actualización y borrado
- **WHEN** an authenticated or anonymous session updates or deletes an activity row
- **THEN** the database denies it

#### Scenario: Cambio de pedido
- **WHEN** an order detail changes
- **THEN** a trigger writes an activity row for the tenant
