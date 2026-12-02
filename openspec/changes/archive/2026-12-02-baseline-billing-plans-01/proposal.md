## Why

La capacidad `billing-plans` (planes, Stripe, derechos efectivos, cuotas) no tiene spec vigente y es el núcleo de la monetización. Antes de cualquier change comercial hace falta fijar el comportamiento ya implementado en `main` (`f3084b1`) y separar lo que es regla de lo que es pregunta abierta para el propietario.

## What Changes

- Se crea la spec `billing-plans` con 9 requisitos (BIL-01…BIL-09) que describen **solo comportamiento ya implementado**, verificado contra el código de `main` y, para el esquema, contra el catálogo de Production (solo lectura, 02/12/2026).
- Sin cambios de código, migraciones, Stripe ni configuración. Los precios (39 €/79 €) no son requisito (OQ-01).
- Se reconfirman OQ-02…OQ-05 contra el código actual: OQ-03 y OQ-04 ya están resueltos; OQ-02 y OQ-05 siguen abiertos. Se registran OQ-13…OQ-17 nuevas.
- Matriz de evidencias en `docs/sdd-baseline/evidence/billing-plans.md`.

## Capabilities

### New Capabilities
- `billing-plans`: planes autoservicio y por oferta, sesiones de Checkout y portal, suscripción vigente, webhooks de Stripe, derechos efectivos y capacidad de almacenamiento.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad P1 · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: BIL-01…BIL-09 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si `main` avanza sobre `lib/billing/**`, `lib/features/**` o las migraciones de billing.
- Stripe Live sigue diferido: ninguna disponibilidad de este change se afirma para Live (OQ-08, OQ-14).
