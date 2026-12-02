# activity-audit Specification

## Purpose

Registro de actividad de una organización de Gestcopy: eventos alimentados por triggers, solo lectura para roles de gestión, con listado paginado y filtros por entidad, acción, actor y fechas.

## Requirements

### Requirement: ACT-01 Registro alimentado solo por triggers
Gestcopy SHALL write activity rows only from database triggers and RPCs running as the owner role. Authenticated and anonymous roles MUST NOT be able to insert, update or delete activity rows.

#### Scenario: Escritura directa
- **WHEN** an authenticated session inserts an activity row
- **THEN** the database denies it

#### Scenario: Cambio de pedido
- **WHEN** an order detail changes
- **THEN** a trigger writes an activity row for the tenant

### Requirement: ACT-02 Lectura solo para roles de gestión
Gestcopy SHALL let only owner, admin and manager members of a tenant read its activity, through row level security and `list_activity_log`. Staff and viewer MUST be denied and no tenant MUST read another tenant's activity.

#### Scenario: Rol staff
- **WHEN** a staff member lists the activity
- **THEN** the RPC fails with tenant access denied

#### Scenario: Otro tenant
- **WHEN** a manager of tenant A lists tenant B
- **THEN** the call is denied

### Requirement: ACT-03 Listado paginado y acotado
Gestcopy SHALL list activity by tenant ordered by date with a page size between 1 and 100 (25 by default) and MUST reject a date range whose start is after its end.

#### Scenario: Tamaño excesivo
- **WHEN** a caller asks for 500 rows per page
- **THEN** at most 100 rows are returned

#### Scenario: Rango inválido
- **WHEN** the start date is after the end date
- **THEN** the RPC fails with invalid date range

### Requirement: ACT-04 Filtro virtual de cambio de responsable
Gestcopy SHALL expose the filter `order.assignee_changed` as a virtual filter over stored `order.details_changed` rows whose metadata field is `assigned_team_member_id`, and the filter `order.details_changed` MUST exclude those rows. Stored rows MUST NOT be rewritten.

#### Scenario: Filtro responsable
- **WHEN** the assignee filter is applied
- **THEN** only assignee changes are returned

#### Scenario: Filtro detalles
- **WHEN** the details filter is applied
- **THEN** assignee changes are excluded

### Requirement: ACT-05 Actividad de la secuencia de trabajo
Gestcopy SHALL record `order.work_steps_changed`, `order.work_step_completed` and `order.work_step_reopened` events on the order, with the names of that moment, and MUST NOT include note text or reasons in note events.

#### Scenario: Paso completado
- **WHEN** a step is marked done
- **THEN** an order.work_step_completed event is recorded with the names of that moment

#### Scenario: Nota editada
- **WHEN** a post-it is edited
- **THEN** its event carries no text
