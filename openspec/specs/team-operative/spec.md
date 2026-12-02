# team-operative Specification

## Purpose

Personal operativo de una organización de Gestcopy: fichas de trabajador independientes del acceso, vínculo explícito con un usuario y elegibilidad única para ser responsable de pedidos y presupuestos.

## Requirements

### Requirement: TEM-01 Personal independiente del acceso
Gestcopy SHALL keep a team member card independent of tenant access: a card MAY exist without a linked user, and revoking a user's access MUST NOT delete the card or the orders assigned to it.

#### Scenario: Ficha sin usuario
- **WHEN** a manager creates a team member without a linked user
- **THEN** the card is stored and can be assigned

#### Scenario: Acceso revocado
- **WHEN** a linked user loses tenant access
- **THEN** the card and its assignments are kept

### Requirement: TEM-02 Vínculo explícito usuario-trabajador
Gestcopy SHALL link a user to a team member only by explicit action, never by matching name or email. The user MUST hold an active membership of the same tenant and MUST be linked to at most one team member per tenant.

#### Scenario: Usuario ya vinculado
- **WHEN** a user linked to another team member is linked again
- **THEN** the link is refused as already_linked

#### Scenario: Acceso revocado
- **WHEN** the user's membership is inactive
- **THEN** the link is refused as membership_inactive

### Requirement: TEM-03 Gestión del personal por roles de gestión
Gestcopy SHALL allow creating and updating team members only to owner, admin or manager roles and MUST reject an empty name. A member of another tenant MUST NOT be reachable.

#### Scenario: Rol staff
- **WHEN** a staff member updates a team member
- **THEN** the RPC denies access with 42501

#### Scenario: Nombre vacío
- **WHEN** the name is blank
- **THEN** the RPC fails with a validation error

### Requirement: TEM-04 Regla única de elegibilidad del responsable
Gestcopy SHALL accept as assigned team member of an order or quote only a person of the same tenant who is active and can receive orders. The check MUST run in the database for every write path, MUST allow clearing the assignee and MUST keep assignments that already exist.

#### Scenario: Responsable no elegible
- **WHEN** an order is assigned to a member who cannot receive orders
- **THEN** the write fails with SQLSTATE 22023

#### Scenario: Asignación previa
- **WHEN** a member stops being eligible after being assigned
- **THEN** the existing assignment is kept

### Requirement: TEM-05 Ficha propia al aceptar una invitación
Gestcopy SHALL create the invitee's own team member card when an invitation is accepted, even if the invitee has a staff or viewer role, without granting that role permission to create cards for others.

#### Scenario: Invitado staff
- **WHEN** a staff invitee accepts an invitation
- **THEN** their own card is created

#### Scenario: Alta ajena
- **WHEN** a staff member creates another person's card
- **THEN** the insert is denied
