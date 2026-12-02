## Contexto

Estado observado el 02/12/2026 (Production, solo lectura, y `main` `ab63db2`):

- Planes: `mvp` 0 € (core, actividad, 5 GiB), `basic` 39 € (añade `quotes` y `clients_import`, 5 GiB) y `pro` 79 € (mismas funciones, 50 GiB).
- `clients_import` está **retenida** para todos los tenants (`billing_private.feature_rollouts`, decisión D2 del 28/10): el plan la incluye comercialmente y nadie la tiene activa.
- `order_sticky_notes`, `order_work_sequence`, `order_custom_labels` y `order_work_sheet_ficha` **no están en ningún plan**: existen solo por override en tenants concretos (2 overrides activos en cada una de las dos primeras). `ai_voice_orders` y `pro_early_access` tampoco figuran en planes.
- `core_clients`, `core_orders` y `core_team` están en los planes y nada las consume (OQ-17).
- Estado de los 6 tenants: `sur4` con Pro activa, `demo` con la suscripción interna `mvp`, `billing-sandbox` con Basic cancelada y 3 sin suscripción.
- En código, todo consumo pasa ya por `tenantHasFeature` (`lib/features/tenant-has-feature.ts`, un RPC por función; `loadOrderFeatures` hace 4 por petición). Devuelve false ante cualquier error. La capacidad de almacenamiento y la puerta `tenants.active` se leen por separado.

## Decisiones técnicas

1. **Una lectura, una respuesta.** `resolve_tenant_entitlements_v1(p_tenant_id)` devuelve un JSON con `access` (hoy `normal` o `inactive`; `grace` y `restricted` los aporta el change de impagos), `plan`, `features` (código → `enabled`, `source` en `override`, `plan`, `held` o `none`) y `storage` (`bytes`, `source`). Reutiliza `resolveFeatureEnabled`, los overrides, `feature_rollouts` y `resolve_tenant_storage_capacity_v1`: no duplica reglas.
2. **Módulo de aplicación único.** `lib/entitlements/` expone `getTenantEntitlements(supabase, tenantId)` con caché por petición y reescribe `tenantHasFeature` y `loadOrderFeatures` sobre él, sin cambiar su firma pública.
3. **Distinguir «no incluido» de «no disponible».** El módulo devuelve `{ status: "unavailable" }` ante un error. Las rutas que hoy tratan el error como false mantienen ese resultado (nada se habilita), y las que puedan responder 503 lo harán según AUTH-01.
4. **Sin cambio de comportamiento comercial.** Con los mismos datos, cada derecho resuelve igual que hoy. El change no altera planes, overrides ni rollouts.
5. **Vigilancia en CI.** Test que falla si `tenant_has_feature` o `resolve_tenant_storage_capacity_v1` se llaman fuera de `lib/entitlements/` y del wrapper.

## Diferencias entre la implementación actual y los requisitos comerciales

| # | Requisito comercial (fuente: `docs/BILLING-PRO-OFFERS-V1.md`, decisiones de Ruben) | Estado actual | Decisión |
|---|---|---|---|
| 1 | Basic incluye gestión operativa, presupuestos estándar e importación de clientes | `clients_import` retenida para todos | D-6 |
| 2 | Basic y Pro incluyen core de pedidos, clientes, equipo, actividad y almacenamiento | `core_*` en los planes, sin consumo | D-7 |
| 3 | Funciones de la ficha de pedido (post-its, secuencia, etiquetas, hoja de ficha) | En ningún plan; solo overrides | D-5 |
| 4 | Pago fallido con política de cortesía y recuperación | Sin política; `past_due` conserva acceso y cuota y pierde funciones | D-1 a D-4 |
| 5 | Planes vendibles: Basic por autoservicio, Pro por oferta | `mvp` activo sin camino de contratación | D-8 |
| 6 | Intervalo de facturación | Solo mensual en `billing_prices` | D-9 |

## Decisiones N2 agrupadas (para resolver conjuntamente)

- **D-1** Duración de la cortesía por impago (OQ-02, OQ-18): ventana de reintentos de Stripe o número fijo de días.
- **D-2** Comportamiento restringido: lectura sin creación ni edición (recomendado) frente a bloqueo total; y si `unpaid`, `incomplete` y `paused` entran directamente en restringido.
- **D-3** Aviso por correo al owner al entrar en cortesía y al restringirse, y su texto.
- **D-4** Qué ocurre con Kiosk y los accesos públicos de un tenant restringido.
- **D-5** Funciones de la ficha de pedido: incluidas en Basic o Pro, add-on de pago, o solo por override.
- **D-6** Liberar la importación de clientes (hoy retenida) para los planes que la incluyen, y cuándo.
- **D-7** `core_clients`, `core_orders`, `core_team` (OQ-17): aplicar como límites o retirarlas.
- **D-8** Plan `mvp` (OQ-16): sacarlo del catálogo vendible; `demo` lo usa como suscripción interna.
- **D-9** Intervalo anual (OQ-15).
- **D-10** Precios de Stripe como requisito o como configuración externa (OQ-01).
- **D-11** Uso Live existente (Pro de SUR4) frente a «Stripe Live diferido» y activación definitiva (OQ-08, OQ-14).
- **D-12** Retención de tenants `pending_billing` abandonados: cuándo borrarlos y liberar el slug (límite de ONB-06).
- **D-13** Acceso de Ruben al sandbox de Stripe Test para los E2E y la comprobación del precio Pro de 79 € (OQ-13).

## Equivalencia de derechos efectivos y aislamiento multi-tenant (verificación N1, 02/12/2026)

**Regla de equivalencia.** `resolve_tenant_entitlements_v1` no puede cambiar ningún derecho: para cada tenant y cada función debe devolver exactamente lo que devuelven hoy `tenant_has_feature` y `resolve_tenant_storage_capacity_v1`. Cualquier diferencia buscada es un cambio comercial N2 aparte, no parte de este change. Incluye las particularidades vigentes, que se conservan tal cual: la prioridad `override` → plan (`active`/`trialing`) → ninguno; la función retenida (`held`) apaga el derecho de plan; y el plan **no filtra `subscriptions.livemode`** (comentario de la propia función): hoy hay una suscripción activa en Test y otra en Live y ambas cuentan. Corregirlo sería una decisión aparte.

**Tamaño verificable por completo.** Production (solo lectura, 02/12/2026): 6 tenants activos, 13 funciones, 7 overrides (todos habilitados), 1 función retenida, 2 suscripciones activas (una Test y una Live) y 4 canceladas, 3 tenants sin suscripción: 78 combinaciones. La equivalencia se comprueba de forma exhaustiva, no por muestreo.

**Pruebas de equivalencia (suite SQL).** (a) Para cada combinación de fixtures —override verdadero/falso, plan `active`/`trialing`/`past_due`/`canceled`/ausente, función retenida, tenant inactivo, suscripción Test y Live a la vez— el valor de cada función en la lectura única es igual al de `tenant_has_feature`, y la capacidad de almacenamiento y su fuente igual a `resolve_tenant_storage_capacity_v1`. (b) Antes de activar el consumo en la aplicación se ejecuta la misma comparación en Production **en solo lectura** sobre las 78 combinaciones y se adjunta el resultado a la PR de implementación. (c) Un test de CI compara el conjunto de códigos de función de la lectura con la tabla `features` para que una función nueva no quede fuera.

**Pruebas de aislamiento multi-tenant (suite SQL).** (a) Un miembro activo del tenant A que pide los derechos del tenant B no recibe nada (mismo criterio que `tenant_has_feature`: `false`/vacío). (b) Un usuario autenticado sin membresía activa no recibe nada, ni uno con membresía desactivada. (c) `anon` no tiene `EXECUTE`. (d) La función toma el tenant de la membresía del llamador y de ningún parámetro de confianza; los valores de otro tenant no aparecen en ninguna columna devuelta. (e) `service_role` mantiene el acceso operativo actual. (f) Dos tenants con el mismo plan y overrides distintos devuelven resultados distintos y estables al alternar las llamadas.

## Orden y riesgos

Migración aditiva primero, después el módulo y la reescritura de `tenantHasFeature`. Riesgo principal: regresión silenciosa de una función; se mitiga con una prueba de equivalencia que compara, para cada tenant sintético y función, la lectura nueva con `tenant_has_feature`. Aplicar en Production exige autorización independiente, backup B1.3 verificado (< 2 h) y verificación posterior.
