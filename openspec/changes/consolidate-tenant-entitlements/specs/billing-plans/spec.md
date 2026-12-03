## ADDED Requirements

### Requirement: BIL-13 Lectura única de derechos efectivos
Gestcopy SHALL expose one server-side read that returns, for a tenant, its access state, current plan, every feature with its enabled value and source (`override`, `plan`, `held` or `none`), and its storage capacity with source. It MUST apply BIL-08 and BIL-09, keep overrides and granted offers first, and return nothing to a caller without an active membership in the tenant.

#### Scenario: Fuente del derecho
- **WHEN** a tenant has an override for a feature and a plan that also includes it
- **THEN** the read reports the override value with source `override`

#### Scenario: Función retenida
- **WHEN** a plan includes a feature whose rollout is held
- **THEN** the read reports it disabled with source `held`

#### Scenario: Derechos vigentes de SUR4
- **WHEN** the read runs for a tenant with an active Pro offer and active overrides, such as SUR4
- **THEN** every feature and the storage capacity resolve exactly as `tenant_has_feature` and `resolve_tenant_storage_capacity_v1` did before

#### Scenario: Sin membresía
- **WHEN** a caller without an active membership requests the entitlements
- **THEN** the read returns no data

### Requirement: BIL-14 Un solo punto de consumo
Gestcopy SHALL read tenant entitlements in application code only through the shared entitlements module. A CI test MUST fail when application code outside that module calls `tenant_has_feature` or `resolve_tenant_storage_capacity_v1` directly.

#### Scenario: Llamada directa
- **WHEN** a route calls the `tenant_has_feature` RPC outside the shared module
- **THEN** the CI test fails and names the file

### Requirement: BIL-15 Lectura no disponible distinguible
Gestcopy SHALL treat an error of the entitlements read as not entitled for every feature and MUST report it as unavailable, distinct from a plan that does not include the feature. A route that depends on the read SHALL answer 503 for an unavailable read and 403 for a missing entitlement.

#### Scenario: Base de datos no disponible
- **WHEN** the entitlements read fails with a database error
- **THEN** no feature is enabled and the route answers 503

#### Scenario: Plan sin la función
- **WHEN** the read succeeds and the feature is not included
- **THEN** the route answers 403

### Requirement: BIL-20 Funciones de la ficha incluidas en Basic y Pro
Gestcopy SHALL include `order_sticky_notes`, `order_work_sequence`, `order_custom_labels` and `order_work_sheet_ficha` in the Basic and Pro plans. Advanced automations MUST NOT be included in Basic; they are granted only by Pro or by a catalog add-on. Existing overrides keep priority over the plan.

#### Scenario: Tenant Basic
- **WHEN** a tenant with a current Basic subscription and no overrides opens an order
- **THEN** post-its, work sequence, labels and the work sheet are enabled with source `plan`

#### Scenario: Override existente
- **WHEN** a tenant has an override disabling one of these features
- **THEN** the feature stays disabled with source `override`

### Requirement: BIL-21 Derechos estructurales del core
Gestcopy SHALL treat `core_clients`, `core_orders` and `core_team` as structural rights included in every sellable plan and reported as enabled for any tenant with access. They MUST NOT be evaluated as numeric limits on clients, orders or team members.

#### Scenario: Derecho estructural
- **WHEN** the entitlements read runs for a tenant with a current Basic or Pro subscription
- **THEN** the three core rights are enabled and no count limit is attached to them

### Requirement: BIL-22 Plan MVP solo interno
Gestcopy SHALL keep the `mvp` plan for internal subscriptions only. It MUST NOT be offered in the billing page nor accepted by Checkout, and it MUST NOT have a Stripe price.

#### Scenario: Checkout de MVP
- **WHEN** an owner requests Checkout for the `mvp` plan
- **THEN** the request is rejected and no checkout attempt is created

### Requirement: BIL-23 Intervalo de facturación según catálogo
Gestcopy SHALL accept a billing interval in Checkout only when the catalog holds an active price for that plan, interval and Stripe mode. The catalog MAY hold `month` and `year` prices; at launch only monthly prices are active.

#### Scenario: Intervalo anual sin precio activo
- **WHEN** an owner requests a yearly Checkout and no active yearly price exists
- **THEN** the request is rejected as an invalid interval and no attempt is created

#### Scenario: Intervalo anual con precio activo
- **WHEN** an active yearly price exists for the plan and mode
- **THEN** Checkout uses that catalog price

### Requirement: BIL-24 Catálogo de precios versionado
Gestcopy SHALL read plan prices only from active rows of the price catalog, each linked to a Stripe price id per mode. A price change MUST add a new row and deactivate the previous one instead of editing its amount, and functional code MUST NOT hardcode price amounts.

#### Scenario: Cambio de precio
- **WHEN** an operator tries to update the amount of an existing catalog price
- **THEN** the update is rejected and a new row must be created

#### Scenario: Importe en el código
- **WHEN** functional code outside the catalog reader embeds a plan price amount
- **THEN** the CI check fails and names the file
