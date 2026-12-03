## 1. Migración (requiere autorización independiente para Production)

- [x] 1.1 Crear `supabase/migrations/20261203100000_billing_expire_abandoned_checkouts_v1.sql`: `expire_abandoned_checkout_attempts_v1(p_limit)` con `EXECUTE` solo a `service_role`
- [x] 1.2 Crear el script de rollback (`DROP FUNCTION`) en `supabase/rollbacks/`

## 2. Aplicación

- [x] 2.1 Ruta `GET /api/internal/billing/expire-checkouts` con `CRON_SECRET` (mismo control que `/api/internal/files/cleanup`), añadida a las allowlists de `api-route-guards.test.ts` y `HOST_GATE_EXEMPT_PATHS`
- [x] 2.2 Entrada de cron en `vercel.json` (infraestructura: autorización expresa)

## 3. Pruebas (una por escenario)

- [x] 3.1 `supabase/tests/phase75_billing_expire_abandoned_checkouts.sql`: intento `open` vencido pasa a `expired`; `completed`, `settled` y `open` vigente no cambian (ONB-05)
- [x] 3.2 `lib/billing/expire-checkouts-route.test.ts`: la ruta autentica con `CRON_SECRET` en tiempo constante antes de cualquier acceso privilegiado y falla cerrada sin secreto (ONB-05)
- [x] 3.3 Misma suite SQL: el informe cuenta el tenant `pending_billing` de más de 30 días y no lo modifica (ONB-06)
- [x] 3.4 Añadir la suite al job Database de `release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`
- [ ] 3.5 Misma suite SQL: un tenant pendiente dentro de la retención de 30 días no se cuenta (ONB-06, D-12)

## 4. Cierre

- [ ] 4.1 Actualizar `docs/sdd-baseline/evidence/onboarding.md` (ONB-05 y ONB-06, disponibilidad por entorno) y marcar OQ-05 como resuelta
- [ ] 4.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
