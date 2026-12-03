## 1. Sin acceso al sandbox

- [x] 1.1 `e2e/staging/stripe-guard.ts` y su test: rechaza claves Live, destinos Production y tenants no sintéticos (BIL-16)
- [ ] 1.2 Escenarios 3 a 7 de la matriz con tenants sintéticos y eventos firmados localmente (versión local de rutas hecha en `lib/billing/stripe-e2e-local.test.ts`; falta la ejecución contra Staging con el tenant `e2e`)
- [x] 1.3 Test funcional del rechazo de un miembro no owner en Checkout y portal (cierra la verificación parcial de BIL-03)
- [ ] 1.4 Escenarios 11, 12, 14 y 16 (impagos sin sandbox) cuando exista la implementación de `add-subscription-dunning-and-recovery`

## 2. Con el sandbox separado de Live (D-13 aprobado)

- [ ] 2.1 Configurar el sandbox de Stripe Test separado de Live, su clave restringida y su webhook en Staging (Work, con autorización operativa; nunca claves Live)
- [ ] 2.2 Escenarios 1, 2, 8, 9, 10, 13 y 15 contra el sandbox sobre Staging, con reloj de pruebas para el impago
- [ ] 2.3 Comprobar en Stripe Test si existe el precio Pro de 79 € sin asociar (OQ-13) sin crear nada
- [ ] 2.4 Limpieza de objetos con marca sintética

## 3. Cierre

- [ ] 3.1 Actualizar `docs/sdd-baseline/evidence/billing-plans.md` con las ejecuciones registradas (fecha, SHA y resultado de los 16 escenarios: condición de apertura D-11)
- [ ] 3.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
