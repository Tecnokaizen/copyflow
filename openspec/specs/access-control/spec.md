# access-control Specification

## Purpose

Control de acceso de los usuarios de una organización de Gestcopy: roles, invitaciones, protección del último propietario y transferencia explícita de la propiedad.

## Requirements

### Requirement: ACC-01 Cinco roles y owner no invitable
Gestcopy SHALL assign each membership one of the roles owner, admin, manager, staff or viewer. An invitation MUST carry one of admin, manager, staff or viewer; owner is never invitable.

#### Scenario: Rol de invitación válido
- **WHEN** an authorized member invites with role manager
- **THEN** the invitation is created with that role

#### Scenario: Invitar a owner
- **WHEN** an invitation asks for role owner
- **THEN** it is rejected

### Requirement: ACC-02 Invitación con caducidad y reenvío limitado
Gestcopy SHALL create each invitation with an expiry of seven days and SHALL limit how often an invitation can be resent. Creating and resending MUST NOT return the invitation token to the authenticated caller.

#### Scenario: Reenvío frecuente
- **WHEN** an invitation is resent again within the limit
- **THEN** the resend is refused

#### Scenario: Token oculto
- **WHEN** an owner creates or resends an invitation
- **THEN** the RPC response contains no token

### Requirement: ACC-03 Token de invitación solo para el servidor
Gestcopy SHALL deliver an invitation token only through `issue_tenant_invitation_delivery`, executable by `service_role` alone, which revalidates invitation, tenant, actor and role and rotates the token hash under lock before sending the email.

#### Scenario: Entrega por servidor
- **WHEN** the server issues a delivery for a valid invitation
- **THEN** the token is returned only to the server and its hash is rotated

#### Scenario: Llamada de usuario
- **WHEN** an authenticated user calls the issue function
- **THEN** execution is denied

### Requirement: ACC-04 Una invitación no modifica cuentas existentes
Gestcopy SHALL NOT let an invitation resolve, rewrite or confirm an existing Auth account. When the email already exists, direct signup MUST answer 409 `ACCOUNT_EXISTS` and the preview MUST report that login is required.

#### Scenario: Email ya registrado
- **WHEN** signup by invitation uses an existing email
- **THEN** the route answers 409 ACCOUNT_EXISTS and no credential changes

#### Scenario: Vista previa
- **WHEN** the invited email has an account in any state
- **THEN** the preview reports requires_login

### Requirement: ACC-05 Siempre un owner activo
Gestcopy SHALL NOT allow a change that leaves a tenant without an active owner. Changing the role of, or deactivating, the last active owner MUST fail with error `GTO01`, and only an owner may manage another owner.

#### Scenario: Último owner
- **WHEN** the only active owner is demoted or deactivated
- **THEN** the RPC fails with GTO01

#### Scenario: Otro owner
- **WHEN** another active owner exists
- **THEN** an owner can manage the target owner

### Requirement: ACC-06 Transferencia de propiedad explícita
Gestcopy SHALL let only the authenticated owner transfer ownership, to another active member of the same tenant, after typing the literal confirmation `TRANSFERIR`. Concurrent membership mutations of one tenant MUST be serialized.

#### Scenario: Transferencia válida
- **WHEN** the owner confirms with TRANSFERIR for an active member
- **THEN** ownership moves to that member

#### Scenario: Destino inactivo
- **WHEN** the target membership is inactive
- **THEN** the RPC fails with GTO02
