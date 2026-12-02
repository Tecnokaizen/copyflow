## Why

La capacidad `onboarding` (alta de pago idempotente y reanudable) no tiene spec vigente y es la puerta de contratación autónoma de un cliente nuevo. Antes de decidir cambios comerciales hace falta fijar el comportamiento ya implementado en `main` (`f3084b1`).

## What Changes

- Se crea la spec `onboarding` con 4 requisitos (ONB-01…ONB-04) que describen **solo comportamiento ya implementado**, verificado contra el código de `main` y, para el esquema, contra el catálogo de Production (solo lectura, 02/12/2026).
- Sin cambios de código, migraciones, Stripe ni configuración. El slug reservado y duplicado ya lo cubre `TEN-06` de `platform-tenancy`.
- La limpieza de checkouts abandonados sigue abierta (OQ-05, reconfirmada).
- Matriz de evidencias en `docs/sdd-baseline/evidence/onboarding.md`.

## Capabilities

### New Capabilities
- `onboarding`: alta de organización de pago desde el host de la app, checkout idempotente y reanudable y activación del tenant por webhook verificado.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad P1 · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: ONB-01…ONB-04 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si `main` avanza sobre `app/api/onboarding/**`, `lib/onboarding/**` o las migraciones de onboarding.
- Dependencia: `BIL-04` y `BIL-06` de `billing-plans` (Checkout y webhook) en el mismo PR.
