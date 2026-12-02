## Contexto

Stripe Test es inaccesible desde esta sesión: el conector solo expone la cuenta Live. Hay arnés de Staging (`e2e/staging/harness.ts`, `guard.ts`, tenant `e2e`) y scripts de solo lectura (`scripts/billing/stripe-readonly-audit.ts`). El webhook ya valida firma y `livemode` (BIL-06).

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

Los escenarios sin sandbox se ejecutan con tenants sintéticos y eventos firmados localmente; los del sandbox quedan preparados y se ejecutan cuando Ruben conceda acceso.

## Riesgos

Una clave Live en el entorno: la guarda la rechaza antes de cualquier llamada. Datos huérfanos en Stripe Test: marca sintética y limpieza al final de cada ejecución.
