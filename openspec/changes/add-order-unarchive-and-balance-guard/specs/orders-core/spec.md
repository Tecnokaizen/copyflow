## MODIFIED Requirements

### Requirement: ORD-03 Archivado de pedidos terminales
Gestcopy SHALL archive an order only when its status is closed or cancelled, MUST answer HTTP 409 with code `ORDER_NOT_TERMINAL` otherwise, SHALL treat archiving an already archived order as an idempotent replay, and MUST reject edits to an archived order with HTTP 409 and code `ORDER_ARCHIVED`. An order with an outstanding balance MUST NOT be archived without explicit confirmation and SHALL be answered with HTTP 409 and code `pending_balance`.

#### Scenario: Pedido no terminal
- **WHEN** a member archives an order whose status is neither closed nor cancelled
- **THEN** the request is rejected with HTTP 409 and code `ORDER_NOT_TERMINAL`

#### Scenario: Archivado repetido
- **WHEN** a member archives an order that is already archived
- **THEN** the request succeeds with `replay` true and nothing changes

#### Scenario: Edición de un archivado
- **WHEN** a member changes the status of an archived order
- **THEN** the request is rejected with HTTP 409 and code `ORDER_ARCHIVED`

#### Scenario: Saldo pendiente sin confirmar
- **WHEN** a member archives a terminal order whose total exceeds the collected amount without confirming the balance
- **THEN** the request is rejected with HTTP 409 and code `pending_balance` and the order is not archived

#### Scenario: RPC de archivado anterior
- **WHEN** a member calls the previous archive RPC, which cannot confirm, for a terminal order with an outstanding balance
- **THEN** the call fails without archiving and the order is unchanged

#### Scenario: Saldo pendiente confirmado
- **WHEN** a member archives a terminal order with an outstanding balance and confirms it explicitly
- **THEN** the order is archived

## ADDED Requirements

### Requirement: ORD-07 Desarchivado controlado
Gestcopy SHALL let only an owner or admin unarchive an order through a controlled RPC that takes the tenant from the caller, SHALL treat unarchiving an order that is not archived as an idempotent replay, and MUST record the unarchive in the activity log. Unarchiving MUST NOT change the reference, the status, the payments, the receipts or the earlier activity of the order.

#### Scenario: Desarchivado por un admin
- **WHEN** an admin unarchives an archived order
- **THEN** `archived_at` is cleared, the order is editable again and the action is logged

#### Scenario: Historial preservado
- **WHEN** an archived order with payments and a receipt is unarchived
- **THEN** its reference, status, payments, receipt files and earlier activity are unchanged

#### Scenario: Rol sin permiso
- **WHEN** a manager or staff member unarchives an archived order
- **THEN** the request is rejected with SQLSTATE 42501 and the order stays archived

#### Scenario: Desarchivado repetido
- **WHEN** an admin unarchives an order that is not archived
- **THEN** the request succeeds with `replay` true and nothing changes
