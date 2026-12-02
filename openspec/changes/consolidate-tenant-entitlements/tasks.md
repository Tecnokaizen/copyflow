## 1. Base de datos (requiere autorización independiente para Production)

- [ ] 1.1 Crear `supabase/migrations/20261204110000_tenant_entitlements_read_v1.sql`: `resolve_tenant_entitlements_v1(p_tenant_id)` `STABLE`, sin escritura, `EXECUTE` solo a `authenticated` y `service_role` (BIL-13, BIL-21)
- [ ] 1.2 Crear `supabase/migrations/20261204120000_plan_features_order_tools_v1.sql`: las cuatro funciones de la ficha en `basic` y `pro` (BIL-20)
- [ ] 1.3 Crear `supabase/migrations/20261204130000_billing_prices_immutable_amount_v1.sql`: trigger que rechaza editar importe, moneda, intervalo o id de Stripe (BIL-24)
- [ ] 1.4 Scripts de rollback de 1.1 a 1.3 en `supabase/rollbacks/`

## 2. Aplicación

- [ ] 2.1 `lib/entitlements/`: `getTenantEntitlements` con caché por petición y estado `unavailable` (BIL-15)
- [ ] 2.2 Reescribir `tenantHasFeature` y `loadOrderFeatures` sobre el módulo, sin cambiar sus firmas
- [ ] 2.3 Validar el intervalo de Checkout contra el catálogo activo en lugar de `BILLING_INTERVALS` (BIL-23)

## 3. Pruebas (una por escenario)

- [ ] 3.1 `supabase/tests/phase78_tenant_entitlements_read.sql`: override sobre plan informa fuente `override` (BIL-13)
- [ ] 3.2 Misma suite: función retenida informa `held` (BIL-13)
- [ ] 3.3 Misma suite: tenant con oferta Pro y overrides resuelve igual que `tenant_has_feature` y `resolve_tenant_storage_capacity_v1` para cada función (BIL-13)
- [ ] 3.4 Misma suite: sin membresía no devuelve datos (BIL-13)
- [ ] 3.4b Equivalencia exhaustiva (override, plan activo/en prueba/vencido/cancelado/ausente, función retenida, tenant inactivo, suscripción Test y Live a la vez): valor y fuente iguales a `tenant_has_feature` y `resolve_tenant_storage_capacity_v1`
- [ ] 3.4c Aislamiento: miembro de A no obtiene datos de B; membresía desactivada, nada; `anon` sin `EXECUTE`; `service_role` conserva el acceso operativo; dos tenants con el mismo plan y overrides distintos no se mezclan
- [ ] 3.4d Antes de activar el consumo, la misma equivalencia en Production en solo lectura sobre las 78 combinaciones actuales, adjunta a la PR
- [ ] 3.4e Test de CI: el conjunto de códigos de la lectura coincide con la tabla `features`
- [ ] 3.5 `ci/release-gate/entitlements-single-entry.test.ts`: llamada directa a los RPC fuera del módulo falla y nombra el fichero (BIL-14)
- [ ] 3.6 `lib/entitlements` (rutas): lectura caída 503 y sin derecho 403 (BIL-15)
- [ ] 3.7 Misma suite SQL: tenant Basic sin overrides obtiene las cuatro funciones por plan (BIL-20)
- [ ] 3.8 Misma suite SQL: override `false` prevalece sobre el plan (BIL-20)
- [ ] 3.9 Misma suite SQL: `core_*` habilitados y sin límite asociado (BIL-21)
- [ ] 3.10 `lib/billing/checkout-parse.test.ts`: Checkout de `mvp` rechazado sin intento (BIL-22)
- [ ] 3.11 Prueba de Checkout: intervalo anual sin precio activo rechazado (BIL-23)
- [ ] 3.12 Misma prueba: intervalo anual con precio activo usa ese precio (BIL-23)
- [ ] 3.13 Misma suite SQL: editar `unit_amount` de una fila existente se rechaza (BIL-24)
- [ ] 3.14 `ci/release-gate/no-hardcoded-prices.test.ts`: importe o id de precio en código funcional falla (BIL-24)
- [ ] 3.15 Añadir la suite al job Database de `release-gate.yml` y a `ci/release-gate/db-suite-coverage.test.ts`

## 4. Liberación de `clients_import` (D-6; operación en Production con autorización propia)

- [ ] 4.1 Suite de aislamiento de importación entre tenants en CI y verde
- [ ] 4.2 QA E2E de importación en Staging (`e2e/staging/clients-import-qa.mts`) con evidencia
- [ ] 4.3 Revisión del arquitecto y autorización de Ruben
- [ ] 4.4 `set_feature_rollout_v1('clients_import', 'released', …)` y verificación posterior

## 5. Cierre

- [ ] 5.1 Actualizar `docs/sdd-baseline/evidence/billing-plans.md` (BIL-13…15 y 20…24, disponibilidad por entorno) y retirar OQ-01, OQ-15, OQ-16 y OQ-17
- [ ] 5.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
