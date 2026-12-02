## Why

El ciclo de pago de Gestcopy se verifica hoy con pruebas unitarias y SQL, pero ninguna ejecución recorre alta, Checkout, webhook, activación de derechos, impago, cancelación y nueva suscripción contra Stripe. La única prueba real previa (S10, octubre) fue manual y quedó abierta. Stripe Live consta como diferido y no se puede probar con cargos reales: la comprobación completa debe hacerse en modo Test, sobre Staging y con tenants sintéticos.

## What Changes

- `BIL-16` (nuevo): suite E2E del ciclo de suscripción en modo Test de Stripe sobre Staging, con una guarda que impide ejecutarla contra Production o con una clave Live, y con marca sintética en todo objeto de Stripe que cree.
- Matriz de escenarios en `design.md`, separando los que no necesitan el sandbox de los que sí.
- Guarda `e2e/staging/stripe-guard.ts` con su test, independiente del sandbox.
- Fuera de alcance: crear precios, productos o cupones; ejecutar nada en Stripe Live; cambios en el webhook.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `billing-plans`: se añade `BIL-16`.

## Impact

- Prioridad P1 · nivel **N1** · clase de merge **M-A** para la guarda, la matriz y los tests sin red; la ejecución contra Stripe Test exige acceso de Ruben al sandbox y su autorización por ejecución.
- Requisitos afectados: BIL-16 (`ADDED`). Cierra la verificación de BIL-03 (rechazo de un no owner) y aporta evidencia de ejecución a BIL-01, BIL-04..07.
- Sin migración y sin cambios de runtime.
- Solapes: `e2e/staging/**` con otros carriles que añadan suites; `billing-plans` con `add-subscription-dunning-and-recovery` y `consolidate-tenant-entitlements` (IDs distintos). El orden lo fija el arquitecto.
