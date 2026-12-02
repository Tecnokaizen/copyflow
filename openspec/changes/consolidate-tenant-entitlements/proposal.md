## Why

Los derechos de un tenant se reparten entre tres lecturas independientes: `tenant_has_feature` (una llamada por función y por petición), `resolve_tenant_storage_capacity_v1` y la puerta `tenants.active`. Ninguna informa de la fuente de un derecho ni distingue un plan sin la función de una lectura caída, y `tenantHasFeature` devuelve false ante cualquier error. Sin un modelo único no se pueden aplicar la cortesía por impago ni los límites comerciales de forma coherente.

## What Changes

- `BIL-13` (nuevo): lectura única `resolve_tenant_entitlements_v1` con acceso, plan, cada función con su fuente y la capacidad de almacenamiento, con las reglas de BIL-08 y BIL-09.
- `BIL-14` (nuevo): el código de aplicación lee derechos solo por un módulo compartido; un test de CI falla ante llamadas directas a los RPC.
- `BIL-15` (nuevo): un error de lectura se informa como no disponible y se distingue de un derecho ausente (503 frente a 403, según AUTH-01).
- Migración aditiva: una función de solo lectura. Sin cambios de planes, precios ni derechos concedidos: lo que cada plan incluye es decisión N2 (ver `design.md`).
- Fuera de alcance: cortesía y estado restringido (`add-subscription-dunning-and-recovery`), cambios de catálogo y de overrides.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `billing-plans`: se añaden `BIL-13`, `BIL-14` y `BIL-15`.

## Impact

- Prioridad P1 · nivel **N1** (modelo técnico) con las decisiones de catálogo en N2 · clase de merge **M-C** (derechos efectivos y migración). Aprobar el change no autoriza el merge ni la migración en Production.
- Requisitos afectados: BIL-13, BIL-14, BIL-15 (`ADDED`).
- Migración (`20261203xxxxxx_tenant_entitlements_read_v1`): función `STABLE` sin escritura, `EXECUTE` a `authenticated` y `service_role`. Rollback: `DROP FUNCTION`.
- Solapes: `billing-plans` y `lib/billing/**` con `add-subscription-dunning-and-recovery` (BIL-10..12 consumirán el estado de acceso de esta lectura); `lib/features/**` con `add-tenant-slug-immutability` no. El orden lo fija el arquitecto.
