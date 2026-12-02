## Contexto

Estado observado el 02/12/2026 (Production, solo lectura, y `main` `ab63db2`):

- Planes: `mvp` 0 € (core, actividad, 5 GiB), `basic` 39 € (añade `quotes` y `clients_import`, 5 GiB) y `pro` 79 € (mismas funciones, 50 GiB).
- `clients_import` está **retenida** para todos los tenants (`billing_private.feature_rollouts`, decisión D2 del 28/10): el plan la incluye comercialmente y nadie la tiene activa.
- `order_sticky_notes`, `order_work_sequence`, `order_custom_labels` y `order_work_sheet_ficha` **no están en ningún plan**: existen solo por override en tenants concretos (2 overrides activos en cada una de las dos primeras). `ai_voice_orders` y `pro_early_access` tampoco figuran en planes.
- `core_clients`, `core_orders` y `core_team` están en los planes y nada las consume (OQ-17).
- Estado de los 6 tenants: `sur4` con Pro activa, `demo` con la suscripción interna `mvp`, `billing-sandbox` con Basic cancelada y 3 sin suscripción.
- En código, todo consumo pasa ya por `tenantHasFeature` (`lib/features/tenant-has-feature.ts`, un RPC por función; `loadOrderFeatures` hace 4 por petición). Devuelve false ante cualquier error. La capacidad de almacenamiento y la puerta `tenants.active` se leen por separado.

## Decisiones técnicas

1. **Una lectura, una respuesta.** `resolve_tenant_entitlements_v1(p_tenant_id)` devuelve un JSON con `access` (`normal` o `inactive`; `grace` y `restricted` los aporta `add-subscription-dunning-and-recovery` mediante `resolve_tenant_billing_access_v1`), `plan`, `features` (código → `enabled`, `source` en `override`, `plan`, `held` o `none`) y `storage` (`bytes`, `source`). Reutiliza las reglas de `tenant_has_feature` (override primero, plan con `active`/`trialing`, retención de `feature_rollouts`) y `resolve_tenant_storage_capacity_v1`, que sigue siendo la fuente de la capacidad (incluye ofertas y mínimos de SUR4): no duplica reglas.
2. **Módulo de aplicación único.** `lib/entitlements/` expone `getTenantEntitlements(supabase, tenantId)` con caché por petición y reescribe `tenantHasFeature` y `loadOrderFeatures` sobre él, sin cambiar su firma pública.
3. **Distinguir «no incluido» de «no disponible».** El módulo devuelve `{ status: "unavailable" }` ante un error. Las rutas que hoy tratan el error como false mantienen ese resultado (nada se habilita), y las que puedan responder 503 lo harán según AUTH-01.
4. **A1 sin cambio de comportamiento comercial.** Con los mismos datos, cada derecho resuelve igual que hoy; lo demuestra una prueba de equivalencia por tenant sintético y función, y la de SUR4 (oferta Pro y overrides).
5. **Vigilancia en CI.** Test que falla si `tenant_has_feature` o `resolve_tenant_storage_capacity_v1` se llaman fuera de `lib/entitlements/` y del wrapper.
6. **Catálogo de la ficha (D-5) como dato, no como código.** A2 añade las cuatro funciones a `plan_features` de `basic` y `pro`. Efecto: los tenants con suscripción Basic o Pro vigente las obtienen por plan; SUR4 ya las tiene por override y no cambia; un override `false` sigue mandando. No existe hoy ninguna función de «automatización avanzada»: cuando exista, se añadirá solo a `pro` o como add-on de catálogo.
7. **Core estructural (D-7).** `core_*` se informan como derecho estructural (`enabled = true` para cualquier tenant con acceso y plan vendible) y ningún código las usa como cuota. Se mantienen en `plan_features` por trazabilidad.
8. **MVP interno (D-8).** Ya garantizado por `BILLING_PLAN_CODES` y la ausencia de precio Stripe: se fija como requisito y se prueba; `demo` conserva su suscripción interna.
9. **Intervalo desde el catálogo (D-9).** `isBillingInterval` deja de ser una lista fija: el intervalo es válido si `resolve-price` encuentra un precio activo para plan, intervalo y modo. La restricción de la tabla ya admite `year`; no se crea ningún precio anual.
10. **Catálogo versionado (D-10).** `billing_prices` es el catálogo: un cambio de precio es una fila nueva y la anterior pasa a `active = false`. A3 impide editar importe, moneda, intervalo o id de Stripe en una fila existente. Las suscripciones ya creadas conservan su precio en Stripe.
11. **Liberación de `clients_import` (D-6).** Sigue retenida hasta superar: suites de aislamiento de importación entre tenants, invariantes de seguridad en CI, QA E2E de importación en Staging (`e2e/staging/clients-import-qa.mts`) y revisión del arquitecto. La liberación se hace con `set_feature_rollout_v1('clients_import','released', …)` y en Production requiere autorización expresa.

## Diferencias entre la implementación actual y los requisitos comerciales

| # | Requisito comercial | Estado actual | Resolución aprobada |
|---|---|---|---|
| 1 | Basic incluye gestión operativa, presupuestos estándar e importación de clientes | `clients_import` retenida para todos | D-6: liberar tras validar |
| 2 | Basic y Pro incluyen core de pedidos, clientes, equipo, actividad y almacenamiento | `core_*` en los planes, sin consumo | D-7: derechos estructurales |
| 3 | Funciones de la ficha de pedido | En ningún plan; solo overrides | D-5: en Basic y Pro |
| 4 | Pago fallido con política de cortesía y recuperación | Sin política | D-1 a D-4 (change de impagos) |
| 5 | Planes vendibles: Basic por autoservicio, Pro por oferta | `mvp` activo sin camino de contratación | D-8: `mvp` interno |
| 6 | Intervalo de facturación | Solo mensual, lista fija en `lib/billing/access.ts` | D-9: según catálogo, lanzamiento mensual |
| 7 | Precios | `billing_prices` con importes editables | D-10: catálogo versionado |

## Decisiones comerciales aprobadas (SDD-038, 02/12/2026)

Ruben aprobó D-1 a D-13 sin excepciones. Registro y destino de cada una:

| Decisión | Contenido | Dónde se aplica |
|---|---|---|
| D-1 | Cortesía de 7 días desde el primer impago, configurable | `add-subscription-dunning-and-recovery` (BIL-10) |
| D-2 | Restringido: lectura, facturación, recuperación y exportación autorizada | `add-subscription-dunning-and-recovery` (BIL-11, BIL-17) |
| D-3 | Correo al owner al impago, antes de restringir y al recuperar | `add-subscription-dunning-and-recovery` (BIL-18) |
| D-4 | Suspender nuevas entradas operativas, Kiosk y entradas públicas, preservando datos | `add-subscription-dunning-and-recovery` (BIL-11, BIL-19) |
| D-5 | Post-its, secuencia, etiquetas y hoja de ficha en Basic y Pro; automatizaciones avanzadas en Pro o add-ons | Este change (BIL-20, A2) |
| D-6 | Liberar la importación de clientes tras validar seguridad, aislamiento y funcionamiento | Este change (decisión 11, tareas 4.x) |
| D-7 | `core_*` como derechos estructurales, no límites | Este change (BIL-21) |
| D-8 | `mvp` exclusivamente interno | Este change (BIL-22) |
| D-9 | Anual preparado, lanzamiento mensual | Este change (BIL-23) |
| D-10 | Catálogo versionado y asociado a Stripe, sin precios en la lógica | Este change (BIL-24, A3) |
| D-11 | SUR4 operativo; apertura comercial general condicionada a Stripe E2E | `add-stripe-e2e-test-mode` (condición de apertura) |
| D-12 | Caducar checkouts abandonados; conservar el tenant 30 días; sin borrado automático | `add-abandoned-checkout-expiry` (ONB-05, ONB-06) |
| D-13 | Sandbox Stripe Test separado de Live | `add-stripe-e2e-test-mode` (tareas 2.x) |

Las decisiones comerciales no sustituyen las autorizaciones técnicas para implementar cambios M-C, fusionarlos, aplicar migraciones o activar cambios comerciales en Production.

## Equivalencia de derechos efectivos y aislamiento multi-tenant (verificación N1, 02/12/2026)

**Regla de equivalencia.** `resolve_tenant_entitlements_v1` no puede cambiar ningún derecho: para cada tenant y cada función debe devolver exactamente lo que devuelven hoy `tenant_has_feature` y `resolve_tenant_storage_capacity_v1`. Cualquier diferencia buscada es un cambio comercial N2 aparte: las aprobadas en SDD-038 (D-5) van en la migración A2, separada de A1 y aplicada después de comprobar la equivalencia. Incluye las particularidades vigentes, que se conservan tal cual: la prioridad `override` → plan (`active`/`trialing`) → ninguno; la función retenida (`held`) apaga el derecho de plan; y el plan **no filtra `subscriptions.livemode`** (comentario de la propia función): hoy hay una suscripción activa en Test y otra en Live y ambas cuentan. Corregirlo sería una decisión aparte.

**Tamaño verificable por completo.** Production (solo lectura, 02/12/2026): 6 tenants activos, 13 funciones, 7 overrides (todos habilitados), 1 función retenida, 2 suscripciones activas (una Test y una Live) y 4 canceladas, 3 tenants sin suscripción: 78 combinaciones. La equivalencia se comprueba de forma exhaustiva, no por muestreo.

**Pruebas de equivalencia (suite SQL).** (a) Para cada combinación de fixtures —override verdadero/falso, plan `active`/`trialing`/`past_due`/`canceled`/ausente, función retenida, tenant inactivo, suscripción Test y Live a la vez— el valor de cada función en la lectura única es igual al de `tenant_has_feature`, y la capacidad de almacenamiento y su fuente igual a `resolve_tenant_storage_capacity_v1`. (b) Antes de activar el consumo en la aplicación se ejecuta la misma comparación en Production **en solo lectura** sobre las 78 combinaciones y se adjunta el resultado a la PR de implementación. (c) Un test de CI compara el conjunto de códigos de función de la lectura con la tabla `features` para que una función nueva no quede fuera.

**Pruebas de aislamiento multi-tenant (suite SQL).** (a) Un miembro activo del tenant A que pide los derechos del tenant B no recibe nada (mismo criterio que `tenant_has_feature`: `false`/vacío). (b) Un usuario autenticado sin membresía activa no recibe nada, ni uno con membresía desactivada. (c) `anon` no tiene `EXECUTE`. (d) La función toma el tenant de la membresía del llamador y de ningún parámetro de confianza; los valores de otro tenant no aparecen en ninguna columna devuelta. (e) `service_role` mantiene el acceso operativo actual. (f) Dos tenants con el mismo plan y overrides distintos devuelven resultados distintos y estables al alternar las llamadas.

## Orden y riesgos

A1 (lectura) → módulo y reescritura de `tenantHasFeature` → A2 (catálogo de la ficha) → A3 (guarda del catálogo) → cambio de intervalo en Checkout. A2 cambia derechos visibles para tenants Basic/Pro sin override: hoy solo afecta a tenants de prueba, pero se aplica por separado. Riesgo principal: regresión silenciosa de una función; se mitiga con una prueba de equivalencia que compara, para cada tenant sintético y función, la lectura nueva con `tenant_has_feature`. Aplicar en Production exige autorización independiente, backup B1.3 verificado (< 2 h) y verificación posterior.
