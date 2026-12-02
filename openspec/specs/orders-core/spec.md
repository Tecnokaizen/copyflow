# orders-core Specification

## Purpose

Alta, concurrencia optimista, ciclo de vida y archivado de los pedidos de un tenant de Gestcopy: cómo se crean, cómo se versionan las ediciones, quién puede cambiar su estado y qué ocurre cuando un pedido terminal se archiva.

## Requirements

### Requirement: ORD-01 Alta de pedido por tenant
Gestcopy SHALL create an order with the tenant resolved on the server, the single initial status configured for that tenant, and a reference unique within the tenant assigned by the database. Creation MUST fail with HTTP 500 when the tenant does not have exactly one initial status.

#### Scenario: Alta correcta
- **WHEN** an authorized member creates an order
- **THEN** the order is stored with the tenant's initial status and a reference unique within the tenant

#### Scenario: Sin estado inicial
- **WHEN** the tenant has no initial order status configured
- **THEN** the request fails with HTTP 500 and no order is created

### Requirement: ORD-02 Versión esperada en cada edición
Gestcopy SHALL require the expected row version on every order edit and MUST answer HTTP 409 with code `ORDER_STALE` when it differs from the stored version. Any update of an order SHALL increment its row version.

#### Scenario: Versión obsoleta
- **WHEN** an edit carries a version older than the stored one
- **THEN** the request is rejected with HTTP 409 and code `ORDER_STALE`

#### Scenario: Versión ausente
- **WHEN** an edit omits `expected_version`
- **THEN** the request is rejected with HTTP 422

### Requirement: ORD-03 Archivado de pedidos terminales
Gestcopy SHALL archive an order only when its status is closed or cancelled, MUST answer HTTP 409 with code `ORDER_NOT_TERMINAL` otherwise, SHALL treat archiving an already archived order as an idempotent replay, and MUST reject edits to an archived order with HTTP 409 and code `ORDER_ARCHIVED`.

#### Scenario: Pedido no terminal
- **WHEN** a member archives an order whose status is neither closed nor cancelled
- **THEN** the request is rejected with HTTP 409 and code `ORDER_NOT_TERMINAL`

#### Scenario: Archivado repetido
- **WHEN** a member archives an order that is already archived
- **THEN** the request succeeds with `replay` true and nothing changes

#### Scenario: Edición de un archivado
- **WHEN** a member changes the status of an archived order
- **THEN** the request is rejected with HTTP 409 and code `ORDER_ARCHIVED`

### Requirement: ORD-04 Ciclo de vida solo mediante RPC
Gestcopy SHALL change `status_id`, `ready_at`, `delivered_at` and `archived_at` of an order only through controlled RPCs, and MUST reject any other change to those columns from a client role with SQLSTATE 42501.

#### Scenario: Escritura directa
- **WHEN** an authenticated client updates `archived_at` of an order directly
- **THEN** the update is rejected with SQLSTATE 42501

### Requirement: ORD-05 Pedido terminal no archivado editable
Gestcopy SHALL keep a closed or cancelled order that is not archived editable, so administrative corrections remain possible until it is archived.

#### Scenario: Corrección tras cerrar
- **WHEN** a member edits the details of a closed order that is not archived
- **THEN** the edit is accepted

### Requirement: ORD-06 Escritura directa limitada al alta
Gestcopy SHALL let authenticated clients write to `orders` directly only to insert a new order within the granted columns, and every other change to an order MUST go through RPCs that take the tenant from the caller.

#### Scenario: Actualización directa
- **WHEN** application code or a client tries to update or delete an order directly
- **THEN** the operation is rejected and the order is unchanged
