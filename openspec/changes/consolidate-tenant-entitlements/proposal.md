## Why

Los derechos de un tenant se reparten entre tres lecturas independientes: `tenant_has_feature` (una llamada por función y por petición), `resolve_tenant_storage_capacity_v1` y la puerta `tenants.active`. Ninguna informa de la fuente de un derecho ni distingue un plan sin la función de una lectura caída, y `tenantHasFeature` devuelve false ante cualquier error. Sin un modelo único no se pueden aplicar la cortesía por impago ni las condiciones comerciales que Ruben aprobó el 02/12/2026 (SDD-038, D-5 a D-10) de forma coherente.

## What Changes

- `BIL-13` (nuevo): lectura única `resolve_tenant_entitlements_v1` con acceso, plan, cada función con su fuente y la capacidad de almacenamiento, con las reglas de BIL-08 y BIL-09.
- `BIL-14` (nuevo): el código de aplicación lee derechos solo por un módulo compartido; un test de CI falla ante llamadas directas a los RPC.
- `BIL-15` (nuevo): un error de lectura se informa como no disponible y se distingue de un derecho ausente (503 frente a 403, según AUTH-01).
- `BIL-20` (nuevo, D-5): post-its, secuencia de trabajo, etiquetas y hoja de ficha incluidos en Basic y Pro; automatizaciones avanzadas solo en Pro o como add-on.
- `BIL-21` (nuevo, D-7): `core_clients`, `core_orders` y `core_team` como derechos estructurales, no límites numéricos.
- `BIL-22` (nuevo, D-8): `mvp` solo interno, no comercializable.
- `BIL-23` (nuevo, D-9): el intervalo se acepta según el catálogo; anual preparado, lanzamiento solo mensual.
- `BIL-24` (nuevo, D-10): catálogo de precios versionado y asociado a Stripe; sin importes en la lógica funcional.
- D-6: liberar `clients_import` (hoy retenida) solo tras validar seguridad, aislamiento y funcionamiento; la liberación en Production es una operación con autorización propia.
- Migraciones: A1 aditiva (lectura única, sin cambio de comportamiento), A2 de catálogo (filas de `plan_features` de D-5) y A3 de guarda del catálogo (sin edición de importes). Overrides, ofertas y derechos vigentes de SUR4 se conservan.
- Fuera de alcance: cortesía y estado restringido (`add-subscription-dunning-and-recovery`, que aporta `grace` y `restricted` a la lectura), crear precios anuales, cambios de overrides.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `billing-plans`: se añaden `BIL-13`, `BIL-14` y `BIL-15`.

## Impact

- Prioridad P1 · nivel **N1** (modelo técnico) y **N2 aprobado** para el catálogo (SDD-038, D-5 a D-10) · clase de merge **M-C** (derechos efectivos y migración). La aprobación comercial no autoriza el merge, las migraciones en Production ni la liberación de `clients_import`: cada una exige autorización expresa de Ruben.
- Requisitos afectados: BIL-13, BIL-14, BIL-15, BIL-20, BIL-21, BIL-22, BIL-23, BIL-24 (`ADDED`).
- Migración A1 (`20261204110000_tenant_entitlements_read_v1`): función `STABLE` sin escritura, `EXECUTE` a `authenticated` y `service_role`. Rollback: `DROP FUNCTION`.
- Migración A2 (`20261204120000_plan_features_order_tools_v1`): inserta las cuatro funciones de la ficha en Basic y Pro (`on conflict do nothing`). Rollback: borrar solo esas filas.
- Migración A3 (`20261204130000_billing_prices_immutable_amount_v1`): trigger que rechaza editar `unit_amount`, `currency`, `billing_interval` o `provider_price_id`. Rollback: `DROP TRIGGER`.
- Solapes: `billing-plans` y `lib/billing/**` con `add-subscription-dunning-and-recovery` (BIL-10..12 consumirán el estado de acceso de esta lectura); `lib/features/**` con `add-tenant-slug-immutability` no. El orden lo fija el arquitecto.
