# Preguntas abiertas y deuda técnica

Un comportamiento observado sospechoso no es requisito: se registra aquí y la baseline sigue sin él. Cada entrada indica la capacidad, el nivel de aprobación que exige resolverla y su origen. Cuando se resuelve, pasa a un change y se elimina de esta lista.

## Preguntas abiertas

| ID | Capacidad | Pregunta | Nivel | Origen |
|---|---|---|---|---|
| OQ-01 | `billing-plans` | Los precios de los planes viven en Stripe: ¿se fijan alguna vez como requisito o se mantienen como configuración externa? | N2 | Plan de implantación SDD, §7.1 |
| OQ-02 | `billing-plans` | Acceso según estado de suscripción. Reconfirmado el 02/12/2026 sobre `f3084b1`: el acceso del tenant depende de `tenants.active`, no de `subscriptions.status` (`lib/tenant/current-tenant.ts` lo declara expresamente), así que `canceled` o `past_due` no retiran el acceso. Decidir si es la política comercial o falta un change | N2 | Auditoría de lanzamiento (01/10) · baseline-billing-plans-01 |
| OQ-05 | `onboarding` | Limpieza de checkouts abandonados. Reconfirmado el 02/12/2026: no hay job ni función de caducidad para tenants `pending_billing` ni para intentos `open` (`billing_checkout_attempts`, `expires_at` sin consumidor). Production no tiene hoy tenants pendientes | N2 | Auditoría de lanzamiento (01/10) · baseline-onboarding-01 |
| OQ-06 | `files-storage` | Comportamiento «fail-open» señalado en la baseline mínima de `files-storage` (FIL-01/02): decidir si es intencionado antes de convertirlo en requisito | Por clasificar | Plan de implantación SDD, §7 |
| OQ-07 | `billing-plans` | Ledger de IA (BR-32): sin capacidad propia hasta decidir `ai-voice-orders` | N2 | Plan de implantación SDD, §7 |
| OQ-13 | `billing-plans` | `billing_prices` de Production (02/12/2026) tiene Basic en Test y Basic y Pro en Live, y ninguna fila de Pro en Test. Falta comprobar en Stripe Test, en solo lectura, si existe un precio Pro de 79 €/mes sin asociar; no crear precios duplicados. Sin conexión de lectura a Stripe en esta sesión (conector `connect_incomplete`). Lo cubre `add-subscription-dunning-and-recovery` (tarea 1.2) | N2 | baseline-billing-plans-01 |
| OQ-14 | `billing-plans` | Las filas Live de Production son una suscripción Pro `active` (fin de periodo 16/12/2026), una Basic Live cancelada, un intento `completed` y un intento `open` vencido (02/12/2026), con Stripe Live consignado como diferido (OQ-08). Confirmar en Stripe, sin modificar nada, su estado real y el modo configurado antes de dar la disponibilidad «Production» | N2 | baseline-billing-plans-01 |
| OQ-15 | `billing-plans` | `billing_prices` solo contiene precios mensuales; sin precio anual aunque el intervalo se valida contra una lista fija. Decidir si se ofrece intervalo anual | N2 | baseline-billing-plans-01 |
| OQ-16 | `billing-plans` | Plan `mvp` (0,00 €, activo) sin precio de Stripe ni camino de contratación; hay una suscripción interna `active`. Se mantiene como candidato a plan interno: no se cambia nada hasta decidir si sale del catálogo vendible | N2 | baseline-billing-plans-01 |
| OQ-17 | `billing-plans` | Las funcionalidades `core_clients`, `core_orders` y `core_team` figuran en `plan_features` pero no se halló consumo en `lib/` ni `app/`: no limitan nada. Decidir si deben aplicarse o retirarse | N2 | baseline-billing-plans-01 |
| OQ-18 | `billing-plans` | Inconsistencia sobre `past_due`: cuenta como vigente en Checkout (BIL-04) y en la capacidad de almacenamiento (BIL-09), pero `tenant_has_feature` solo resuelve funcionalidades con `active` o `trialing` (BIL-08); un tenant en `past_due` pierde ya funcionalidades de plan y conserva acceso y cuota. Lo recoge `add-subscription-dunning-and-recovery` | N2 | baseline-billing-plans-01 |
| OQ-08 | `billing-plans` | Stripe Live diferido (cuenta definitiva pendiente). Disponibilidad «Desactivado» hasta una autorización sensible independiente | N2 | Decisión previa |

La auditoría de lanzamiento tiene dos meses: lo ya resuelto se descarta al redactar la baseline.

## Deuda técnica conocida

| ID | Asunto | Observación |
|---|---|---|
| DT-01 | Cobertura Stripe E2E | Aplazada por decisión previa; ajena a SEC-2 |
| DT-02 | QA-12 (Kiosk con zona horaria) | Aplazado; ajeno a SEC-2 |
| DT-03 | Vigilancia de la primera invitación real (SEC-2) | El flujo de crear/reenviar invitación con la migración aplicada no se ha ejercitado en Production; validado en Staging. Revisar los logs de la primera invitación real |
