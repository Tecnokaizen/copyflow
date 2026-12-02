## Why

La capacidad `platform-security` (aislamiento por RLS, superficie anónima mínima, funciones privilegiadas acotadas y rutas API con guarda) protege a todos los tenants y no tiene spec vigente. Hay que fijar lo que ya hace cumplir el catálogo de Production y el Release gate de `main` (`f3084b1`) antes de proponer cambios de seguridad.

## What Changes

- Se crea la spec `platform-security` con 7 requisitos (SCY-01…SCY-07) que describen **solo comportamiento ya implementado**, anclado en `supabase/tests/release_gate_security_invariants.sql` y `ci/release-gate/api-route-guards.test.ts`, y comprobado en Production con consultas de solo lectura (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: los privilegios `REFERENCES`/`TRIGGER` de `anon` sobre `order_files` y `stores` (OQ-30) y el alcance sintáctico del test de guardas (OQ-32) quedan en `docs/sdd-baseline/open-questions.md`.
- Matriz de evidencias en `docs/sdd-baseline/evidence/platform-security.md`.

## Capabilities

### New Capabilities
- `platform-security`: invariantes de seguridad de base de datos y de la superficie API que se verifican en cada Release gate.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad P0 · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: SCY-01…SCY-07 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian la allowlist de RPC anónimas o `ci/release-gate/**`.
