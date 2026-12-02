## Why

Hoy un pago fallido no tiene política: `past_due` cuenta como suscripción vigente para Checkout y para la cuota de almacenamiento, pero las funcionalidades del plan solo se resuelven con `active` o `trialing`, y el acceso del tenant no depende de la suscripción (OQ-02, OQ-18). No hay periodo de cortesía definido, ni camino documentado de recuperación, ni forma de detectar que Stripe y Gestcopy divergen. Sin esto no se puede cobrar de forma autónoma con seguridad.

## What Changes

- `BIL-10` Periodo de cortesía: un tenant en `past_due` conserva acceso y funcionalidades del plan durante un periodo configurable contado desde el primer pago fallido.
- `BIL-11` Estado restringido y recuperación: pasado el periodo sin pago, el tenant pasa a un estado restringido que conserva todos los datos y la lectura; un pago correcto lo devuelve al estado normal sin intervención manual.
- `BIL-12` Reconciliación en solo lectura entre Stripe y `subscriptions`, por modo, que informa de diferencias sin modificar ninguno de los dos lados.
- Migración aditiva: columna `subscriptions.past_due_since` y función de lectura del estado de acceso.
- Sin cambios de precios, planes, derechos ni condiciones comerciales: la duración de la cortesía y el comportamiento restringido son decisiones N2 recogidas en `design.md`.
- Fuera de alcance: caducidad de checkouts (`add-abandoned-checkout-expiry`), activar Stripe Live, borrado de datos.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `billing-plans`: se añaden `BIL-10`, `BIL-11` y `BIL-12`.

## Impact

- Prioridad P1 · nivel **N2** (acceso según estado de suscripción y condiciones comerciales: decide Ruben) con revisión técnica N1 · clase de merge **M-C** (billing, derechos efectivos, acceso y migración). Aprobar el change no autoriza el merge ni la migración en Production.
- Requisitos afectados: BIL-10, BIL-11, BIL-12 (nuevos, `ADDED`).
- Migración (`20261202xxxxxx_billing_past_due_grace_v1`): aditiva (columna nullable y función). Rollback: `DROP FUNCTION` y `DROP COLUMN`; sin pérdida de datos de negocio.
- Orden: migración A (aditiva) → código (webhook rellena `past_due_since`; puerta de acceso) → sin migración B. La puerta de acceso se activa con una bandera desactivada por defecto.
- Solapes: `lib/billing/webhook.ts` y `billing-plans` con `add-abandoned-checkout-expiry` (misma spec, migraciones distintas): el orden lo fija el arquitecto.
