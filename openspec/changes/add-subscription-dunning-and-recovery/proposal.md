## Why

Hoy un pago fallido no tiene política: `past_due` cuenta como suscripción vigente para Checkout y para la cuota de almacenamiento, pero las funcionalidades del plan solo se resuelven con `active` o `trialing`, y el acceso del tenant no depende de la suscripción (OQ-02, OQ-18). Ruben aprobó la política comercial el 02/12/2026 (SDD-038, D-1 a D-4): 7 días de cortesía configurables, acceso restringido en modo lectura, avisos al owner y suspensión de entradas públicas. Falta implementarla de forma segura, idempotente y tras una bandera.

## What Changes

- `BIL-10` Cortesía de 7 días configurable desde el primer impago (`past_due_since`); eventos repetidos, desordenados o nuevos intentos de cobro no la reinician (D-1).
- `BIL-11` Acceso restringido: lectura, facturación, recuperación del servicio y exportación autorizada; sin creación ni edición; recuperación automática al pagar; bandera de aplicación desactivada por defecto (D-2).
- `BIL-12` Reconciliación en solo lectura entre Stripe y `subscriptions` (sin cambios).
- `BIL-17` Transiciones explícitas de `canceled`, `unpaid`, `incomplete` y `paused` al estado de acceso, definidas antes de implementarlas.
- `BIL-18` Avisos al owner al impago, antes de restringir y al recuperar, idempotentes por episodio (D-3).
- `BIL-19` Kiosk y entradas públicas suspendidas durante la restricción, sin tocar datos (D-4).
- Migración aditiva: `subscriptions.past_due_since` con trigger, configuración de cortesía, registro de avisos y función de lectura del estado de acceso.
- Fuera de alcance: caducidad de checkouts (`add-abandoned-checkout-expiry`), activar Stripe Live, borrado de datos, activar la bandera en Production.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `billing-plans`: se añaden `BIL-10`, `BIL-11`, `BIL-12`, `BIL-17`, `BIL-18` y `BIL-19`.

## Impact

- Prioridad P1 · nivel **N2 aprobado** (SDD-038, D-1 a D-4) con revisión técnica N1 de las transiciones de BIL-17 · clase de merge **M-C** (billing, acceso y migración). La aprobación comercial no autoriza implementar el merge, aplicar la migración ni activar la bandera en Production: cada una exige autorización expresa e independiente de Ruben.
- Requisitos afectados: BIL-10, BIL-11, BIL-12, BIL-17, BIL-18, BIL-19 (`ADDED`).
- Migración A (`20261204100000_billing_dunning_grace_v1`): aditiva (columna nullable con trigger, dos tablas de `billing_private` y funciones de lectura). Rollback: script en `supabase/rollbacks/` que retira trigger, funciones, tablas y columna; no hay datos de negocio que perder. Sin migración B.
- Orden: migración A → código (estado de acceso, puertas y avisos tras la bandera `billing_private.dunning_settings.enforcement_enabled`, desactivada) → activación por autorización. Implementación en borrador: #216.
- Solapes: `billing-plans` con `consolidate-tenant-entitlements` (el estado de acceso entra en su lectura única) y con `add-stripe-e2e-test-mode` (escenario 8); `lib/billing/webhook.ts` con `add-abandoned-checkout-expiry`; `release-gate.yml` con cualquier change que añada suites. El orden lo fija el arquitecto.
