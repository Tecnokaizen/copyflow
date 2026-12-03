## Why

Un checkout abandonado queda `open` para siempre: el estado `expired` solo se asigna cuando el mismo tenant inicia otro checkout, y el webhook no procesa `checkout.session.expired`. Production conserva hoy un intento Live `open` cuyo `expires_at` venció el 29/09/2026 (OQ-05). Sin caducidad, el estado de los intentos no refleja la realidad y no hay forma de saber qué altas están abandonadas.

## What Changes

- `ONB-05` Caducidad de intentos abandonados: un trabajo programado protegido marca como `expired` los intentos `creating` u `open` vencidos, sin esperar a que el tenant vuelva a pagar.
- `ONB-06` Informe de altas pendientes: el mismo trabajo informa de los tenants `pending_billing` sin pago pasado un umbral, sin borrar ni modificar tenants.
- Migración aditiva: función de servicio `expire_abandoned_checkout_attempts_v1(p_limit)`.
- Ruta protegida `GET /api/internal/billing/expire-checkouts` con `CRON_SECRET` (Vercel Cron llama con GET), entrada en `vercel.json` y alta en las dos allowlists de seguridad que ya cubren `/api/internal/files/cleanup` (exención de la puerta de host y uso del cliente de servicio).
- Fuera de alcance: borrar tenants o liberar slugs de altas abandonadas (decisión N2 de retención), cambiar eventos del webhook en Stripe, activar Stripe Live.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `onboarding`: se añaden `ONB-05` y `ONB-06`.

## Impact

- Prioridad P1 · nivel **N1** (arquitecto) · clase de merge **M-C**: migración, `vercel.json` (infraestructura) y flujo de alta de pago. La decisión de qué hacer con tenants pendientes antiguos es N2 y queda fuera.
- Requisitos afectados: ONB-05, ONB-06 (nuevos, `ADDED`).
- Migración (`20261203100000_billing_expire_abandoned_checkouts_v1`): solo una función nueva. Rollback: `DROP FUNCTION`; los intentos ya marcados `expired` son correctos y no se revierten.
- Solapes: misma spec `billing-plans` no se toca; `onboarding` solo aquí. Con `add-subscription-dunning-and-recovery` comparte lectura de `billing_checkout_attempts` y `vercel.json` no; sin conflicto previsto.
