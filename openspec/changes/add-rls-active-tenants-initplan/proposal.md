## Why

La búsqueda global de pedidos (change `add-global-order-search`, PR #212) depende de la política RLS de lectura de `orders` y `clients`: `using (public.is_tenant_member(tenant_id))`. Esa función `SECURITY DEFINER` se evalúa una vez por fila inspeccionada (≈0,29–0,35 ms cada una). El coste de cualquier lectura con filtro por texto crece de forma lineal con las filas recorridas del tenant, no con las devueltas. Medido en Staging sobre tablas temporales (SDD-042, 03/12/2026), con 5.000 pedidos por tenant la consulta prioritaria tarda ≈1,5 s y la general ≈2,9 s, frente al objetivo de 500 ms. Los índices trigram adicionales en `orders` no se usan, así que no resuelven el problema. Se propone evaluar la pertenencia a tenants activos una sola vez por consulta.

## What Changes

- `SCY-10` (nuevo): las políticas `SELECT` de `orders` y `clients` autorizan por pertenencia a un tenant activo evaluada una vez por sentencia, con resultado equivalente al de `is_active_tenant_member` para cualquier usuario: miembro activo, membresía inactiva, tenant inactivo, sin membresía, varios tenants y sin sesión.
- Función nueva `public.active_tenant_ids()` → `uuid[]`, `SECURITY DEFINER`, `STABLE`, `search_path = ''`, que devuelve los `tenant_id` con membresía activa del `auth.uid()` en tenants activos (`'{}'` sin sesión). `EXECUTE` solo para `authenticated`, `postgres` y `service_role`.
- Las políticas `orders_select_member` y `clients_select_member` pasan a `tenant_id = any ((select public.active_tenant_ids()))`. Las demás políticas, las RPC y `is_tenant_member` no cambian.
- Fuera de alcance: políticas de `INSERT/UPDATE/DELETE`, el resto de tablas con `is_tenant_member`, índices nuevos, optimización de la consulta de búsqueda en sí (ver riesgo a 50.000 pedidos en `design.md`).

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `platform-security`: se añade `SCY-10`.

## Impact

- Prioridad P1 · nivel **N2** (RLS: decide Ruben) con revisión técnica N1 · clase de merge **M-C** (RLS y migración de Production). Aprobar el change no autoriza el merge ni la migración. **Este change solo se presenta para revisión y autorización; no incluye migración aplicada en ningún entorno.**
- Requisitos afectados: SCY-10 (`ADDED`).
- Migración (`2026120xxxxxxx_orders_clients_select_active_tenant_ids_v1`): crea la función y cambia dos políticas dentro de una transacción. Rollback: recrear las dos políticas con `public.is_tenant_member(tenant_id)` y eliminar la función; sin pérdida de datos.
- Orden: revisión del arquitecto → autorización de Ruben → PR con migración y prueba SQL de equivalencia → Staging → release gate → backup B1.3 de menos de 2 h → autorización independiente → Production → consulta de verificación de solo lectura. #212 solo puede promoverse tras este change o tras otra solución que cumpla el objetivo de rendimiento.
- Solapes: `add-global-order-search` (#212) depende de este change para el rendimiento; no comparten ficheros. SCY-10 puede colisionar en numeración con otros changes de `platform-security` en curso; el orden lo fija el arquitecto.
