## 1. Reconciliación previa en solo lectura (sin cambios, sin Stripe Live)

- [ ] 1.1 Conectar el conector de Stripe con permisos de lectura y listar la suscripción Live existente sin modificarla
- [ ] 1.2 Buscar el precio Pro de 79 €/mes en el sandbox de Stripe Test (D-13) por producto e importe; si existe, registrar el identificador y proponer solo su asociación en `billing_prices` (OQ-13); no crear precios
- [ ] 1.3 Comparar importe, moneda e intervalo de los precios de `billing_prices` con Stripe por modo y registrar el resultado en OQ-13

## 2. Migración (requiere autorización independiente para Production)

- [ ] 2.1 Crear `supabase/migrations/20261204100000_billing_dunning_grace_v1.sql`: columna `subscriptions.past_due_since` y su trigger, `billing_private.dunning_settings` (7 días, 48 h), `billing_private.dunning_notifications`, `billing_access_state_v1` y `resolve_tenant_billing_access_v1`
- [ ] 2.2 Crear el script de rollback correspondiente en `supabase/rollbacks/`

## 3. Aplicación (tras la bandera `enforcement_enabled`, desactivada; borrador #216)

- [ ] 3.1 `lib/billing/dunning/`: lectura del estado de acceso, bandera y puerta de mutaciones (402 `billing_restricted`) con la lista de rutas permitidas
- [ ] 3.2 Puerta de Kiosk en el envoltorio `public.submit_kiosk_order` (BIL-19)
- [ ] 3.3 Avisos: reserva idempotente, envío con Resend y disparo desde el webhook (`payment_failed`, `service_restored`)
- [ ] 3.4 Disparo de `restriction_imminent` desde un trabajo diario protegido por `CRON_SECRET` (la entrada de `vercel.json` es infraestructura: autorización expresa)
- [ ] 3.5 Función de reconciliación de solo lectura y su informe (`lib/billing/reconciliation.ts`, en curso en #211)
- [ ] 3.6 Aviso visible en la UI interna del estado `grace` y `restricted`

## 4. Pruebas (una por escenario)

- [ ] 4.1 `supabase/tests/phase74_billing_dunning_grace.sql`: primer impago registra `past_due_since` con la hora del evento (BIL-10)
- [ ] 4.2 Misma suite: nuevo intento fallido con la suscripción ya `past_due` no cambia `past_due_since` (BIL-10)
- [ ] 4.3 `lib/billing/webhook` (unitaria): evento repetido se procesa una vez (BIL-10)
- [ ] 4.4 Misma suite SQL: evento anterior al último aplicado se descarta como `stale` sin tocar estado ni `past_due_since` (BIL-10)
- [ ] 4.5 Misma suite SQL: cambiar `grace_days` recalcula el fin sin mover `past_due_since` (BIL-10)
- [ ] 4.6 Misma suite SQL: cortesía vencida resuelve `restricted` (BIL-11)
- [ ] 4.7 Misma suite SQL: `active` tras impago limpia `past_due_since` y resuelve `normal` (BIL-11)
- [ ] 4.8 `lib/billing/dunning/guard.test.ts`: con la bandera desactivada nada se bloquea; activada, mutación operativa 402 y facturación permitida (BIL-11)
- [ ] 4.9 Misma suite SQL: `unpaid` restringe sin esperar y conserva `past_due_since` (BIL-17)
- [ ] 4.10 Misma suite SQL: `canceled` o `paused` como fila más reciente restringen (BIL-17)
- [ ] 4.11 Misma suite SQL: suscripción interna vigente resuelve `normal` (BIL-17)
- [ ] 4.12 Misma suite SQL: solo `incomplete` resuelve `normal` (BIL-17)
- [ ] 4.13 `lib/billing/dunning/notifications.test.ts`: aviso de impago una vez por episodio (BIL-18)
- [ ] 4.14 Misma suite y SQL: reserva repetida no envía un segundo aviso (BIL-18)
- [ ] 4.15 Misma suite: aviso previo dentro de la ventana con la fecha de restricción (BIL-18)
- [ ] 4.16 Misma suite: aviso de recuperación solo tras un aviso de impago del episodio (BIL-18)
- [ ] 4.17 `lib/kiosk` (ruta): Kiosk rechaza el pedido de un tenant restringido sin crear nada (BIL-19)
- [ ] 4.18 Misma prueba: con acceso normal Kiosk acepta pedidos (BIL-19)
- [ ] 4.19 `lib/billing/reconciliation.test.ts`: estado distinto y suscripción solo en Stripe se informan sin escribir (BIL-12)
- [ ] 4.20 Añadir la suite al job Database de `release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`
- [ ] 4.21 Escenario 8 de `add-stripe-e2e-test-mode` (reloj de pruebas) contra el sandbox

## 5. Cierre

- [ ] 5.1 Actualizar `docs/sdd-baseline/evidence/billing-plans.md` (BIL-10…12 y 17…19, disponibilidad por entorno: bandera desactivada = «Desactivado») y retirar OQ-02 y OQ-18
- [ ] 5.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
