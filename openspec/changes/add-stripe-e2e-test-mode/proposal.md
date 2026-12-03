## Why

El ciclo de pago de Gestcopy se verifica hoy con pruebas unitarias y SQL, pero ninguna ejecución recorre alta, Checkout, webhook, activación de derechos, impago, cancelación y nueva suscripción contra Stripe. La única prueba real previa (S10, octubre) fue manual y quedó abierta. Ruben decidió el 02/12/2026 (SDD-038) mantener SUR4 operativo en Live y condicionar la apertura comercial general a que esta verificación pase (D-11), en un sandbox de Stripe Test separado de Live (D-13), sobre Staging y con tenants sintéticos.

## What Changes

- `BIL-16` (nuevo): suite E2E del ciclo de suscripción en modo Test de Stripe sobre Staging, con una guarda que impide ejecutarla contra Production o con una clave Live, y con marca sintética en todo objeto de Stripe que cree.
- Matriz de escenarios en `design.md`, separando los que no necesitan el sandbox de los que sí, ampliada con la política de impagos aprobada (repetidos, desordenados, reintentos, avisos y Kiosk).
- Condición de apertura comercial general (D-11): matriz completa en verde contra el sandbox y registrada en la matriz de evidencias. SUR4 sigue operativo en Live mientras tanto.
- Guarda `e2e/staging/stripe-guard.ts` con su test, independiente del sandbox.
- Fuera de alcance: crear precios, productos o cupones; ejecutar nada en Stripe Live; cambios en el webhook.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `billing-plans`: se añade `BIL-16`.

## Impact

- Prioridad P1 · nivel **N1**, con **N2 aprobado** para el sandbox separado (D-13) y la condición de apertura (D-11) · clase de merge **M-A** para la guarda, la matriz y los tests sin red. Configurar el sandbox y sus claves en Staging es configuración remota (Work, con autorización operativa); abrir la contratación general en Production es una activación comercial con autorización propia.
- Requisitos afectados: BIL-16 (`ADDED`). Cierra la verificación de BIL-03 (rechazo de un no owner) y aporta evidencia de ejecución a BIL-01, BIL-04..07.
- Sin migración y sin cambios de runtime.
- Solapes: `e2e/staging/**` con otros carriles que añadan suites; `billing-plans` con `add-subscription-dunning-and-recovery` y `consolidate-tenant-entitlements` (IDs distintos). El orden lo fija el arquitecto.
