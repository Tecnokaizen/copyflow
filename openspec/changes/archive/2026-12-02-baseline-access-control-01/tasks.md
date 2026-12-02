## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] ACC-01: `lib/auth/membership-roles.test.ts`, `lib/access/payload.test.ts`, `supabase/tests/phase8_invitation_personal.sql`
- [x] ACC-02: `supabase/tests/phase2cb_resend_rate_limit.sql`, `phase70_invitation_token_server_only.sql`
- [x] ACC-03: `supabase/tests/phase70_invitation_token_server_only.sql`, `phase71_invitation_issue_concurrency.sh`, `lib/invitations/delivery.test.ts`
- [x] ACC-04: `supabase/tests/phase69_invitation_containment.sql`, `phase9_invitation_direct_signup.sql`, `phase10_invitation_account_state.sql`, `lib/invitations/flow.test.ts`
- [x] ACC-05: `lib/access/owner-protection.test.ts`, `supabase/tests/phase38_tenant_ownership_transfer.sql`, `phase39_membership_mutation_lock.sql`
- [x] ACC-06: `lib/access/ownership-transfer.test.ts`, `phase38_tenant_ownership_transfer.sql`, `phase39_membership_mutation_deadlock.sh`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/access-control.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
