# Matriz de evidencias — `platform-security`

Spec: `openspec/specs/platform-security/spec.md` (tras archivar `baseline-platform-security-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success (jobs App, Database y Backup recovery). Production: consultas de solo lectura al catálogo el 02/12/2026.

Cobertura: **Parcial** (7 requisitos de la baseline mínima). Fuera de esta baseline: privilegios `REFERENCES`/`TRIGGER` de `anon` (OQ-30) y alcance sintáctico del test de guardas (OQ-32).

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| SCY-01 | N0 · baseline-platform-security-01 | Implementado (`f3084b1`) | PASS (02/12/2026, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), job Database) | Production: BD (0 tablas públicas sin RLS) | BD: bloque 1 de `supabase/tests/release_gate_security_invariants.sql`; event trigger `ensure_rls` (migración `20260907171432_remote_schema`) |
| SCY-02 | N0 · baseline-platform-security-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: BD (`anon` sin los cinco privilegios; ver OQ-30 para `REFERENCES`/`TRIGGER`) | BD: bloque 2 de `release_gate_security_invariants.sql` |
| SCY-03 | N0 · baseline-platform-security-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: BD (`anon` ejecuta solo las 4 RPC de la allowlist) | BD: bloque 5 y constante `v_anon_rpcs` de `release_gate_security_invariants.sql` |
| SCY-04 | N0 · baseline-platform-security-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: BD (0 tablas con TRUNCATE para `authenticated`) | BD: bloque 3 de `release_gate_security_invariants.sql`; suite `supabase/tests/phase36_truncate_privilege_hardening.sql` |
| SCY-05 | N0 · baseline-platform-security-01 | Implementado (`f3084b1`) | PASS (ídem; guard: `migration-guard.test.ts`, job App) | Production: BD (0 funciones definer sin `search_path`) | BD: bloque 4 de `release_gate_security_invariants.sql`; App: regla `definer-search-path` no exonerable en `ci/release-gate/migration-guard.ts`; suite `phase37_security_definer_trigger_hardening.sql` |
| SCY-06 | N0 · baseline-platform-security-01 | Implementado (`f3084b1`) | PASS (ídem) | Production: BD (4 esquemas privados sin USAGE para los 4 roles) | BD: bloque 6 de `release_gate_security_invariants.sql` |
| SCY-07 | N0 · baseline-platform-security-01 | Implementado (`f3084b1`) | PASS (ídem, job App). Limitación: la prueba es sintáctica (OQ-32) | Production: app (113 rutas en `main`) | App: `TENANT_GUARDS`, `OTHER_GUARDS`, `EXCEPTIONS`, `ADMIN_CLIENT_ROUTES` en `ci/release-gate/api-route-guards.test.ts` |
| SCY-10 (en curso, no vigente) | N2 · `add-rls-active-tenants-initplan`; SDD-045 autoriza solo implementación y pruebas aisladas, el merge M-C no está autorizado | Candidato en la rama de #218; no fusionado | PASS en CI sobre el head `02c284a` ([run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106); merge temporal `674627e`): phase80 y ciclo migración/rollback/reaplicación con negativas sobre el esquema completo (ver `openspec/changes/add-rls-active-tenants-initplan/evidence/trazabilidad.md`). Pendiente: `EXPLAIN` en Staging (4.3b) | No desplegado: ni Staging ni Production tienen `active_tenant_ids()` ni las políticas nuevas | BD: `supabase/tests/phase80_orders_clients_select_active_tenant_ids.sql` y `phase80_orders_clients_select_active_tenant_ids_cycle.sh` (ciclo migración, rollback, reaplicación y negativas); migración `20261204130000_orders_clients_select_active_tenant_ids_v1.sql` |

Production y `main` coinciden en estos invariantes; no hay requisito marcado «Solo en Git».
