# quotes Specification

## Purpose

Presupuestos de Gestcopy: acceso por feature, creación idempotente, versiones con PDF oficial inmutable, transiciones controladas y conversión idempotente a pedido.

## Requirements

### Requirement: QUO-01 Acceso por feature y rol operativo
Gestcopy SHALL allow the quotes module only to members with an operative role in a tenant that has the `quotes` feature enabled. The API MUST answer 401 without session, 404 when the feature is off and 403 when the role is not operative.

#### Scenario: Feature apagada
- **WHEN** the tenant does not have the quotes feature
- **THEN** the API answers 404

#### Scenario: Rol viewer
- **WHEN** a viewer calls a quotes endpoint with the feature on
- **THEN** the API answers 403

### Requirement: QUO-02 Creación de borrador idempotente
Gestcopy SHALL create a quote draft idempotently, so that repeating the same creation request returns the original operation even after later edits or transitions, and SHALL recover an interrupted creation without leaving orphan data.

#### Scenario: Reintento
- **WHEN** the same creation request is repeated
- **THEN** the original quote is returned and no duplicate is created

#### Scenario: Creación interrumpida
- **WHEN** a creation was interrupted before finishing
- **THEN** the recovery path completes it for the same client

### Requirement: QUO-03 Totales derivados en servidor
Gestcopy SHALL derive quote totals on the server from rounded line amounts, and SHALL NOT accept totals sent by the client. Commercial invariants MUST hold at the database level for every version.

#### Scenario: Totales del cliente
- **WHEN** a client sends its own totals
- **THEN** the stored totals are those derived from the lines

#### Scenario: Invariante violado
- **WHEN** a write breaks a commercial invariant
- **THEN** the database rejects it

### Requirement: QUO-04 Versiones con PDF oficial inmutable
Gestcopy SHALL store a quote version with an official PDF document that cannot be modified or deleted once the version is prepared or sent. An attempt MUST fail with `official_pdf_protected`.

#### Scenario: Borrar PDF oficial
- **WHEN** someone deletes the official PDF of a sent version
- **THEN** the database fails with official_pdf_protected

#### Scenario: Nueva versión
- **WHEN** a sent quote needs changes
- **THEN** a new version is created and the sent one is preserved

### Requirement: QUO-05 Transiciones solo por RPC
Gestcopy SHALL change a quote's commercial status only through `transition_quote_v1` with the expected row version: send from a prepared version, then accept or reject a sent version. A repeated transition MUST replay its result, and a stale version MUST be refused.

#### Scenario: Aceptar sin enviar
- **WHEN** a quote that was not sent is accepted
- **THEN** the RPC refuses the invalid state

#### Scenario: Repetición
- **WHEN** the same accept request is repeated
- **THEN** the earlier result is replayed

### Requirement: QUO-06 Conversión a pedido solo desde aceptado
Gestcopy SHALL convert a quote into an order only when it is accepted with a sent accepted version, using the tenant's single initial order status. Repeating the conversion MUST return the same order as a replay and never create a second one.

#### Scenario: Presupuesto no aceptado
- **WHEN** a quote that is not accepted is converted
- **THEN** the RPC answers invalid_state

#### Scenario: Reintento
- **WHEN** an accepted quote already converted is converted again
- **THEN** the same order is returned as a replay
