# Suites de base de datos fuera de CI

Toda suite de `supabase/tests/` (`*.sql`, `*.sh`) debe ejecutarse en algún workflow
de `.github/workflows/` o figurar aquí con su justificación. Lo comprueba
`ci/release-gate/db-suite-coverage.test.ts`. Una suite sale de esta lista en el
mismo PR que la añade a CI.

Formato: una línea por suite, `- \`nombre\` — motivo · plan`.

## Pendientes de integrar (SEC-3)

- `phase2a_users_permissions` — señala el éxito con `raise exception 'PASS'` y su escenario de onboarding es anterior al onboarding de pago · convertir a `begin … rollback` con salida 0/≠0 y revisar el escenario.
- `quick_order_layout_v1` — depende de los tenants DEMO y SUR4 de los seeds (CI usa `--no-seed`) · sustituirlos por un tenant sintético creado dentro de la suite.

- `phase7_team_roles_operative` — en CI (release gate de #192, 29/11/2026) falla con `ERROR: not authenticated` al final del bloque. Sus expectativas no se corresponden con las funciones actuales · revisar contra los requisitos vigentes antes de integrarla (no se ajusta el test para que pase).

## Fuera de CI con justificación

- `phase58_order_direct_write_guard_api` — necesita la pila HTTP completa (PostgREST + Kong) y el job `database` arranca Supabase sin ellos · propuesta: job `database-api` aparte (PR que toquen `supabase/migrations/**` y ejecución nocturna).
