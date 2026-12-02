## Why

En Production `anon` conserva REFERENCES y TRIGGER sobre `order_files` y `stores`, y los privilegios por defecto del rol `postgres` conceden REFERENCES, TRIGGER y MAINTAIN a `anon` en toda tabla nueva. No son explotables por la API (sin DML, sin CREATE en `public`, sin DDL por PostgREST), pero la invariante de CI solo mira cinco privilegios y la superficie crece con cada tabla. Se propone cerrar la brecha y vigilarla.

## What Changes

- `SCY-02` (modificado): `anon` no tiene REFERENCES, TRIGGER ni MAINTAIN sobre ninguna relación de `public`, además de los cinco privilegios actuales.
- `SCY-08` (nuevo): los privilegios por defecto de `postgres` en `public` no conceden REFERENCES, TRIGGER ni MAINTAIN a `anon`, para que una tabla nueva nazca cerrada.
- Migración aditiva en privilegios: `REVOKE` sobre las tablas existentes y `ALTER DEFAULT PRIVILEGES … REVOKE` para `postgres`. Sin cambios de datos, RLS ni funciones.
- La invariante `release_gate_security_invariants.sql` amplía la comprobación a los tres privilegios.
- Fuera de alcance: `authenticated` conserva REFERENCES, TRIGGER y MAINTAIN en 23 tablas; decidir su revocación es una pregunta aparte (OQ-30, parte b). No se tocan los privilegios por defecto de `supabase_admin` (los gestiona la plataforma).

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `platform-security`: se modifica `SCY-02` y se añade `SCY-08`.

## Impact

- Prioridad P0 · nivel **N2** (grants y superficie de seguridad: decide Ruben) con revisión técnica N1 · clase de merge **M-C** (RLS/grants y migración de Production). Aprobar el change no autoriza el merge ni la migración.
- Requisitos afectados: SCY-02 (`MODIFIED`), SCY-08 (`ADDED`).
- Migración (`2026120xxxxxxx_revoke_anon_structural_privileges_v1`): solo privilegios. Rollback: `GRANT REFERENCES, TRIGGER, MAINTAIN` a `anon` y `ALTER DEFAULT PRIVILEGES … GRANT`; sin pérdida de datos.
- Orden: PR con migración e invariante → Staging → backup B1.3 de menos de 2 h → autorización independiente → Production → consulta de verificación de solo lectura.
- Evidencia previa (02/12/2026, solo lectura): `anon` con REFERENCES o TRIGGER en 2 tablas, sin SELECT/INSERT/UPDATE/DELETE en ninguna, sin CREATE en `public`; `authenticated` con REFERENCES o TRIGGER en 23 tablas. Las RPC anónimas son `SECURITY DEFINER` y no dependen de estos privilegios.
- Solapes: `ci/release-gate` y `supabase/tests/release_gate_security_invariants.sql` con `extend-grant-guard-default-privileges`; el orden lo fija el arquitecto.
