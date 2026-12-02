## 1. Sin acceso al sandbox

- [ ] 1.1 `e2e/staging/stripe-guard.ts` y su test: rechaza claves Live, destinos Production y tenants no sintéticos (BIL-16)
- [ ] 1.2 Escenarios 3 a 7 de la matriz con tenants sintéticos y eventos firmados localmente
- [ ] 1.3 Test funcional del rechazo de un miembro no owner en Checkout y portal (cierra la verificación parcial de BIL-03)

## 2. Con acceso al sandbox (requiere a Ruben)

- [ ] 2.1 Ruben concede acceso a Stripe Test y confirma la cuenta
- [ ] 2.2 Escenarios 1, 2, 8, 9 y 10 contra Stripe Test sobre Staging, con reloj de pruebas para el impago
- [ ] 2.3 Comprobar en Stripe Test si existe el precio Pro de 79 € sin asociar (OQ-13) sin crear nada
- [ ] 2.4 Limpieza de objetos con marca sintética

## 3. Cierre

- [ ] 3.1 Actualizar `docs/sdd-baseline/evidence/billing-plans.md` con las ejecuciones registradas
- [ ] 3.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
