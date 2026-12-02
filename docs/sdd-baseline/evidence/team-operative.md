# Matriz de evidencias — `team-operative`

Spec: `openspec/specs/team-operative/spec.md` (tras archivar `baseline-team-operative-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success (`npx tsx --test` y suites SQL listadas en `.github/workflows/release-gate.yml`).

Cobertura: **Parcial** (5 requisitos de la baseline mínima). Fuera de la baseline: roles de acceso (ver `access-control`), directorio de usuarios y fichas históricas anteriores a la regla de elegibilidad.

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| TEM-01 | N0 · baseline-team-operative-01 | Implementado (`f3084b1`) | PASS parcial: suites `lib/` y SQL de CI en verde; `phase7_team_roles_operative` no se ejecuta en CI (OQ-33) | Production: app + BD | BD: `update_team_member` (migración `20260914190000`) · App: `app/api/team/route.ts`, `app/api/team/[id]/route.ts` · Test: `operative-profile.test.ts`, `phase7_team_roles_operative.sql` (manual) |
| TEM-02 | N0 · baseline-team-operative-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app | App: `evaluateLinkChange` (`lib/team/link.ts`), `app/api/team/[id]/link/route.ts` · Test: `link.test.ts`, `association.test.ts` |
| TEM-03 | N0 · baseline-team-operative-01 | Implementado (`f3084b1`) | PASS parcial: suites `lib/` y SQL de CI en verde; `phase7_team_roles_operative` no se ejecuta en CI (OQ-33) | Production: BD (migración `20260914190000`) | BD: `update_team_member` (migración `20260914190000`) · App: `lib/team/payload.ts` · Test: `payload.test.ts`, `phase7_team_roles_operative.sql` (manual) |
| TEM-04 | N0 · baseline-team-operative-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app + BD | BD: `team_member_is_assignable`, `tg_assignee_eligibility_guard` (migración `20261022130000`) · App: `lib/team/assignee-eligibility.ts` · Test: `assignee-eligibility.test.ts`, `phase59_assignee_eligibility.sql` |
| TEM-05 | N0 · baseline-team-operative-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: BD (migración `20260915143000`) | BD: `tg_activity_log_team_member` con arranque propio (migración `20260915143000`) · Test: `phase11_invitation_team_member_bootstrap.sql` |
