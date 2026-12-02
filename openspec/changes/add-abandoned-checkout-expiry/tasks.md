## 1. Migración (requiere autorización independiente para Production)

- [ ] 1.1 Crear `supabase/migrations/20261202xxxxxx_billing_expire_abandoned_checkouts_v1.sql`: `expire_abandoned_checkout_attempts_v1(p_limit)` con `EXECUTE` solo a `service_role`
- [ ] 1.2 Crear el script de rollback (`DROP FUNCTION`) en `supabase/rollbacks/`

## 2. Aplicación

- [ ] 2.1 Ruta `POST /api/internal/billing/expire-checkouts` con `CRON_SECRET` (mismo control que `/api/internal/files/cleanup`)
- [ ] 2.2 Entrada de cron en `vercel.json` (infraestructura: autorización expresa)

## 3. Pruebas (una por escenario)

- [ ] 3.1 `supabase/tests/phase75_billing_expire_abandoned_checkouts.sql`: intento `open` vencido pasa a `expired`; `completed`, `settled` y `open` vigente no cambian (ONB-05)
- [ ] 3.2 `lib/billing/expire-checkouts-route.test.ts`: llamada sin secreto rechazada y sin cambios (ONB-05)
- [ ] 3.3 Misma suite SQL: el informe cuenta el tenant `pending_billing` antiguo y no lo modifica (ONB-06)
- [ ] 3.4 Añadir la suite al job Database de `release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`

## 4. Cierre

- [ ] 4.1 Actualizar `docs/sdd-baseline/evidence/onboarding.md` (ONB-05 y ONB-06, disponibilidad por entorno) y marcar OQ-05 como resuelta
- [ ] 4.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
