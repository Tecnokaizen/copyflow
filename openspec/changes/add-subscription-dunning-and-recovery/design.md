## Contexto

Estado observado el 02/12/2026 sobre `main` `f3084b1` y Production (solo lectura):

- `past_due` cuenta como vigente en Checkout (`BIL-04`) y en la capacidad de almacenamiento (`BIL-09`), pero `tenant_has_feature` solo considera `active` y `trialing` (`BIL-08`): un tenant en `past_due` pierde ya hoy las funcionalidades del plan (p. ej. `quotes`, `clients_import`) mientras mantiene el acceso y su cuota (OQ-18).
- El acceso lo gobierna `tenants.active` (`lib/tenant/inactive-gate.ts`), no `subscriptions.status` (OQ-02).
- El webhook ya procesa `invoice.payment_failed` e `invoice.paid` (`lib/billing/webhook.ts`) y el estado `subscriptions.status` admite `past_due`, `unpaid`, `incomplete` y `paused`.
- Production tiene una suscripción Pro live `active` con fin de periodo el 16/12/2026, una Basic live cancelada, y ninguna `past_due` hoy.

## Decisiones técnicas

1. **`past_due_since` en `subscriptions`.** Columna nullable rellenada por la sincronización del webhook al pasar a `past_due` (solo si estaba nula) y limpiada al volver a `active`/`trialing`. Capa: BD (función de sincronización existente) y `lib/billing/webhook.ts`.
2. **Estado de acceso derivado, no almacenado.** Función `resolve_tenant_billing_access_v1(p_tenant_id)` que devuelve `normal`, `grace` o `restricted` a partir de la suscripción vigente y la cortesía. Sin tabla nueva ni estado duplicado.
3. **Puerta de acceso tras una bandera.** El estado `restricted` se aplica donde hoy se resuelve el tenant inactivo, con el mismo patrón y una bandera desactivada por defecto. Hasta que Ruben la active, nada cambia para los clientes. Conserva la tolerancia a fallo de la puerta actual solo si Ruben lo decide (OQ-10).
4. **Una sola política de `past_due`.** La propuesta alinea `BIL-08` y `BIL-09`: en cortesía, funcionalidades y cuota siguen; en restringido, lectura sin creación ni edición. Esto corrige OQ-18 para el caso de cortesía.
5. **Reconciliación sin escritura.** Función de operador que lee Stripe (solo `GET` con clave restringida de lectura) y compara con `subscriptions` por `livemode`; devuelve un informe. No hay arreglo automático: toda corrección sigue la ruta normal del webhook.
6. **Recuperación.** El propietario actualiza la tarjeta en el portal de cliente (`BIL-03`); Stripe reintenta; `invoice.paid` devuelve la suscripción a `active` y el estado derivado vuelve a `normal`. Una suscripción cancelada se recupera con una nueva (`BIL-05`).

## Decisiones N2 pendientes de Ruben (no se fijan aquí)

- **Duración de la cortesía** (valor único de configuración). Opciones habituales: la ventana de reintentos de Stripe (Smart Retries) o un número fijo de días.
- **Comportamiento restringido:** lectura sin creación ni edición (recomendado, conserva datos y permite exportar) frente a bloqueo total de acceso.
- **Aviso al cliente:** si se envía correo al owner al entrar en cortesía y al restringirse (Resend), y con qué texto.
- **Qué pasa con Kiosk y accesos públicos** de un tenant restringido.

## Reconciliación en solo lectura: procedimiento previo (sin cambios)

La conexión del conector de Stripe de esta sesión está incompleta (`connect_incomplete`) y la red del entorno no llega a Stripe, así que este change no se apoya en lecturas de Stripe. Con acceso de lectura se comprobará, sin crear ni modificar nada:

- La suscripción Live existente y su cliente: estado, plan, fin de periodo y `cancel_at_period_end`.
- Si existe en Stripe Test un precio Pro de 79 €/mes sin asociar en `billing_prices` (hoy Gestcopy solo tiene Basic para Test): buscar por producto y por importe antes de nada y no crear precios duplicados.
- Que los precios y suscripciones de Gestcopy coinciden con Stripe en importe, moneda e intervalo por modo.

## Orden de migración y riesgos

A (aditiva): columna y función. Después código y bandera. Sin fase de retirada. Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior.

- Riesgo: activar la bandera sin avisar restringiría a clientes reales; por eso va desactivada y su activación es N2.
- Riesgo: `unpaid`, `incomplete` y `paused` no tienen política aquí; se proponen como estados que entran directamente en restringido, a confirmar.
