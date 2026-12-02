## 1. Reconciliación previa en solo lectura (sin cambios, sin Stripe Live)

- [ ] 1.1 Conectar el conector de Stripe con permisos de lectura y listar la suscripción Live existente sin modificarla
- [ ] 1.2 Buscar el precio Pro de 79 €/mes en Stripe Test por producto e importe; si existe, registrar el identificador y proponer solo su asociación en `billing_prices` (OQ-13); no crear precios
- [ ] 1.3 Comparar importe, moneda e intervalo de los precios de `billing_prices` con Stripe por modo y registrar el resultado en OQ-13 y OQ-14

## 2. Migración (requiere autorización independiente para Production)

- [ ] 2.1 Crear `supabase/migrations/20261202xxxxxx_billing_past_due_grace_v1.sql`: columna `subscriptions.past_due_since` y `resolve_tenant_billing_access_v1`
- [ ] 2.2 Crear el script de rollback correspondiente en `supabase/rollbacks/`

## 3. Aplicación

- [ ] 3.1 Rellenar y limpiar `past_due_since` en la sincronización del webhook
- [ ] 3.2 Puerta de acceso restringido junto a la del tenant inactivo, tras una bandera desactivada por defecto
- [x] 3.3 Función de reconciliación de solo lectura y su informe (`lib/billing/reconciliation.ts`, pura; el origen de datos —conector de Stripe de lectura o API— se conecta aparte)

## 4. Pruebas (una por escenario)

- [ ] 4.1 `supabase/tests/phase74_billing_past_due_grace.sql`: primer fallo registra `past_due_since`; otro fallo no lo cambia (BIL-10)
- [ ] 4.2 Misma suite: cortesía agotada restringe; `invoice.paid` recupera y limpia (BIL-11)
- [x] 4.3 `lib/billing/reconciliation.test.ts`: estado distinto y suscripción solo en Stripe se informan sin escribir (BIL-12)
- [ ] 4.4 Añadir la suite al job Database de `release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`

## 5. Cierre

- [ ] 5.1 Actualizar `docs/sdd-baseline/evidence/billing-plans.md` (BIL-10…12, disponibilidad por entorno) y marcar OQ-02 y OQ-18 como resueltas
- [ ] 5.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
