## Why

`tenants.slug` define el host del tenant (`{slug}.app.gestcopy.com`) y el prefijo de la referencia de cada pedido, pero hoy cualquier owner o admin puede cambiarlo por PostgREST: `authenticated` conserva `UPDATE` sobre `tenants`, la política no limita columnas y ningún trigger protege `slug` (OQ-09, verificado en Production el 02/12/2026). Un cambio rompería el acceso del tenant y la coherencia de referencias.

## What Changes

- Nuevo requisito `TEN-08`: el slug de un tenant es inmutable para clientes autenticados una vez creado.
- Migración aditiva: trigger `BEFORE UPDATE OF slug` sobre `public.tenants` y su función, con el mismo patrón que `trg_tenants_active_immutable` (rechaza con `42501` si `auth.uid()` no es nulo; las rutas de servicio y el propietario de la base de datos no se ven afectados).
- Suite SQL nueva `supabase/tests/phase72_tenant_slug_immutability.sql`, añadida al job Database de `release-gate.yml`.
- Sin cambios de aplicación: ningún código actual escribe `tenants.slug`.
- Fuera de alcance: dominios propios (OQ-11), puerta de inactivos (OQ-10), slugs reservados en la ruta interna (OQ-12).

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `platform-tenancy`: se añade `TEN-08`; `TEN-06` no cambia.

## Impact

- Prioridad P0 · nivel **N1** (arquitecto) · clase de merge **M-C**: toca tenancy, RLS/esquema y requiere migración. El merge y la aplicación en Production exigen autorización expresa de Ruben, independientes entre sí y de la aprobación del change.
- Requisitos afectados: TEN-08 (nuevo, `ADDED`).
- Migración (`20261202xxxxxx_tenant_slug_immutability_v1`, sello definitivo al abrir la PR): una sola migración aditiva. Si falla, se revierte con el script `supabase/rollbacks/` correspondiente (`DROP TRIGGER` y `DROP FUNCTION`): devolver el estado anterior solo reabre la mutabilidad del slug y no expone datos. No es «sin rollback por diseño».
- Riesgo: ninguna ruta de la aplicación actualiza `slug`; verificado por búsqueda de `from("tenants")` en `app/` y `lib/`.
- Solapes: ninguno con los carriles B y C (no comparten spec, ficheros ni migraciones). `docs/sdd-baseline/open-questions.md` es compartido: OQ-09 pasa a resuelto al archivar.
