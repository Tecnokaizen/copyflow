## ADDED Requirements

### Requirement: ORD-08 Alta idempotente de pedidos
Gestcopy SHALL accept an optional idempotency key on order creation and, when the same member of the same tenant repeats it with the same content, return the order already created instead of creating another or consuming a reference. Reusing a key with different content MUST fail with HTTP 422 and a key already used by another member MUST fail with HTTP 409.

#### Scenario: Reintento tras fallo de red
- **WHEN** a member repeats an order creation with the same key and content
- **THEN** the original order is returned with HTTP 200 and no second order or reference is created

#### Scenario: Clave con otro contenido
- **WHEN** a member sends a used key with different order content
- **THEN** the request fails with HTTP 422 and no order is created

#### Scenario: Clave de otro miembro
- **WHEN** a member sends a key already used by another member of the tenant
- **THEN** the request fails with HTTP 409 and the other member's order is not exposed

#### Scenario: Alta sin clave
- **WHEN** an order is created without an idempotency key
- **THEN** it is created as before and is never deduplicated
