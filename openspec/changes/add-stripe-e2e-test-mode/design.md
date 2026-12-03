## Contexto

Ruben aprobó un sandbox de Stripe Test separado de Live (D-13, SDD-038); hasta que esté configurado, Stripe Test sigue inaccesible desde estas sesiones (el conector solo expone la cuenta Live). Hay arnés de Staging (`e2e/staging/harness.ts`, `guard.ts`, tenant `e2e`) y scripts de solo lectura (`scripts/billing/stripe-readonly-audit.ts`). El webhook ya valida firma y `livemode` (BIL-06).

## Guarda

`resolveStripeE2eConfig(env)` exige una clave `sk_test_` o `rk_test_`, rechaza cualquier clave `_live_`, exige que el destino pase `resolveStagingTarget` y que el tenant sea el sintético `e2e`. Todo objeto de Stripe creado lleva `metadata.gestcopy_e2e = "1"` para localizarlo y limpiarlo.

## Matriz de escenarios

| # | Escenario | Requisitos | Necesita sandbox |
|---|---|---|---|
| 1 | Alta de organización de pago hasta Checkout de Basic | ONB, BIL-01 | Sí |
| 2 | Pago correcto: webhook activa el tenant y los derechos de Basic | BIL-06, BIL-08 | Sí |
| 3 | Reintento del mismo evento: una sola vez | BIL-06 | No (firma local) |
| 4 | Evento de modo distinto o firma inválida: rechazo antes de escribir | BIL-06 | No |
| 5 | Segundo Checkout con suscripción vigente: 409 | BIL-04 | No (datos sintéticos) |
| 6 | Miembro no owner pide Checkout o portal: 403 | BIL-03 | No |
| 7 | Pro sin oferta: 403 `offer_required` | BIL-01 | No |
| 8 | Impago con reloj de pruebas (`past_due`) y recuperación por pago | BIL-10, BIL-11 | Sí |
| 9 | Cancelación y nueva suscripción | BIL-05 | Sí |
| 10 | Checkout abandonado caduca | ONB-05 | Sí |
| 11 | `invoice.payment_failed` repetido: `past_due_since` no cambia | BIL-10 | No (firma local + Staging) |
| 12 | Evento anterior al último aplicado: `stale`, sin cambios | BIL-10 | No (firma local + Staging) |
| 13 | Nuevo intento de cobro fallido con la suscripción ya `past_due`: cortesía igual | BIL-10 | Sí (reloj de pruebas) |
| 14 | Cortesía vencida con la bandera activada: mutación 402, facturación permitida | BIL-11 | No (datos sintéticos en Staging) |
| 15 | Avisos de impago, previo y recuperación: uno por episodio | BIL-18 | Sí (reloj de pruebas) |
| 16 | Kiosk de un tenant restringido rechaza el pedido | BIL-19 | No (datos sintéticos en Staging) |

Los escenarios sin sandbox se ejecutan con tenants sintéticos y eventos firmados localmente; los del sandbox quedan preparados y se ejecutan cuando el sandbox separado (D-13) esté configurado en Staging.

## Condición de apertura comercial (D-11)

La contratación general (autoservicio de Basic para tenants nuevos) solo se abre en Production cuando: los 16 escenarios están en verde contra el sandbox, la ejecución consta en `docs/sdd-baseline/evidence/billing-plans.md` con fecha y SHA, y Ruben autoriza la activación. SUR4 sigue operativo en Live y fuera de esta condición. Los escenarios 11 a 16 dependen de `add-subscription-dunning-and-recovery`.

## Riesgos

Una clave Live en el entorno: la guarda la rechaza antes de cualquier llamada. Datos huérfanos en Stripe Test: marca sintética y limpieza al final de cada ejecución.
