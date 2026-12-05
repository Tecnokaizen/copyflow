## Why

`tenants.slug` define el host del tenant (`{slug}.app.gestcopy.com`) y el prefijo de la referencia de los pedidos y presupuestos nuevos, pero hoy cualquier owner o admin puede cambiarlo por PostgREST: `authenticated` conserva `UPDATE` sobre `tenants`, la política no limita columnas y ningún trigger protege `slug` (OQ-09, verificado en Production el 02/12/2026). Un cambio rompería el acceso del tenant, los enlaces ya enviados y la coherencia de referencias.

## What Changes

- Nuevo requisito `TEN-08`: el slug solo cambia por una excepción administrativa autorizada y trazable; ninguna operación ordinaria de la aplicación puede cambiarlo.
- Migración aditiva: trigger `BEFORE UPDATE OF slug` sobre `public.tenants` que rechaza con `42501` todo cambio salvo bajo un marcador de transacción que solo fija el procedimiento de operador.
- Procedimiento de operador `rename_tenant_slug_v1(p_tenant_id, p_new_slug, p_authorization_ref, p_reason)`: ejecutable solo por `service_role`, valida formato, lista reservada y unicidad, y registra la excepción.
- Tabla de auditoría `tenant_slug_changes` (solo inserción, RLS sin políticas para clientes).
- Suite SQL nueva `supabase/tests/phase77_tenant_slug_immutability.sql`, añadida al job Database de `release-gate.yml`.
- Sin cambios de aplicación: ninguna ruta ni pantalla escribe `tenants.slug` ni llama al procedimiento.
- Fuera de alcance: dominios propios (OQ-11), puerta de inactivos (OQ-10), unificar la lista reservada de la ruta interna (OQ-12).

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `platform-tenancy`: se añade `TEN-08`; `TEN-06` no cambia.

## Impact

- Prioridad P0 · nivel **N1** (arquitecto) · clase de merge **M-C**: toca tenancy, RLS/esquema y requiere migración. El merge y la aplicación en Production exigen autorización expresa de Ruben, independientes entre sí y de la aprobación del change. Cada uso futuro del procedimiento en Production es una operación sensible que exige autorización expresa y su referencia queda registrada.
- Requisitos afectados: TEN-08 (nuevo, `ADDED`).
- Migración (`2026120xxxxxxx_tenant_slug_immutability_v1`, sello definitivo al abrir la PR de implementación): una sola migración aditiva (tabla, función, trigger). Si falla, se revierte con el script `supabase/rollbacks/` correspondiente (`DROP TRIGGER`, `DROP FUNCTION`, `DROP TABLE`): devolver el estado anterior solo reabre la mutabilidad del slug y no expone datos; la tabla de auditoría se conserva si ya tiene filas. No es «sin rollback por diseño».
- Riesgo: ninguna ruta de la aplicación actualiza `slug` (búsqueda de `from("tenants")` en `app/` y `lib/`); un script operativo o una migración futura que lo toque pasará a requerir el procedimiento.
- Solapes: ninguno con los carriles B y C (no comparten spec, ficheros ni migraciones). `docs/sdd-baseline/open-questions.md` es compartido: OQ-09 pasa a resuelta al archivar.
