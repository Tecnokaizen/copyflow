## Why

La capacidad `ops-release` (Release gate, guardas de migraciones, aislamiento de Production y recuperación de copias B1.3) decide qué código y qué SQL pueden llegar a Production, y no tiene spec vigente. Hay que fijar lo que ya hace cumplir `main` (`f3084b1`) antes de tocar migraciones o infraestructura.

## What Changes

- Se crea la spec `ops-release` con 7 requisitos (OPS-01…OPS-07) que describen **solo comportamiento ya implementado**, anclado en `ci/release-gate/**`, `lib/supabase/production-guard.ts`, `infra/backup-runner/**` y `.github/workflows/release-gate.yml`.
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: la regla `public-grant` no cubre los privilegios por defecto del esquema (OQ-31) y las suites SQL fuera de CI (`MANUAL_SUITES.md`) quedan en `docs/sdd-baseline/open-questions.md` (OQ-33).
- La ejecución real del runner de copias en Production no es observable desde Git: la matriz la marca «Documentado, no verificado».
- Matriz de evidencias en `docs/sdd-baseline/evidence/ops-release.md`.

## Capabilities

### New Capabilities
- `ops-release`: controles de CI, migraciones, aislamiento de Production y recuperación de copias.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad P0 · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: OPS-01…OPS-07 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian `ci/release-gate/**`, `.github/workflows/**` o `infra/backup-runner/**`.
