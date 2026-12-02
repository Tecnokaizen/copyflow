## 1. Base de datos (requiere autorización independiente para Production)

- [ ] 1.1 Crear `supabase/migrations/20261203xxxxxx_tenant_entitlements_read_v1.sql`: `resolve_tenant_entitlements_v1(p_tenant_id)` `STABLE`, sin escritura, `EXECUTE` solo a `authenticated` y `service_role` (BIL-13)
- [ ] 1.2 Crear el script de rollback (`DROP FUNCTION`) en `supabase/rollbacks/`
- [ ] 1.3 `supabase/tests/phase78_tenant_entitlements_read.sql`: fuente `override`, `plan`, `held` y `none`; sin membresía no devuelve datos (BIL-13)
- [ ] 1.4 Prueba de equivalencia exhaustiva (fixtures: override, plan activo/en prueba/vencido/cancelado/ausente, función retenida, tenant inactivo, suscripción Test y Live a la vez): la lectura nueva coincide con `tenant_has_feature` y con `resolve_tenant_storage_capacity_v1` en valor y fuente
- [ ] 1.4b Pruebas de aislamiento: miembro de A no obtiene datos de B; sin membresía o con membresía desactivada, nada; `anon` sin `EXECUTE`; `service_role` conserva el acceso operativo; dos tenants con el mismo plan y overrides distintos no se mezclan
- [ ] 1.4c Antes de activar el consumo, ejecutar la misma equivalencia en Production en solo lectura sobre las 78 combinaciones actuales (6 tenants × 13 funciones) y adjuntar el resultado a la PR
- [ ] 1.4d Test de CI: el conjunto de códigos de la lectura coincide con la tabla `features`
- [ ] 1.5 Añadir la suite al job Database de `release-gate.yml` y a `ci/release-gate/db-suite-coverage.test.ts`

## 2. Aplicación

- [ ] 2.1 `lib/entitlements/`: `getTenantEntitlements` con caché por petición y estado `unavailable` (BIL-15)
- [ ] 2.2 Reescribir `tenantHasFeature` y `loadOrderFeatures` sobre el módulo, sin cambiar sus firmas
- [ ] 2.3 Test de CI que prohíbe llamadas directas a los RPC fuera del módulo (BIL-14)
- [ ] 2.4 Test de rutas: lectura caída responde 503 y función ausente 403 (BIL-15)

## 3. Cierre

- [ ] 3.1 Actualizar `docs/sdd-baseline/evidence/billing-plans.md` (BIL-13…15)
- [ ] 3.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
