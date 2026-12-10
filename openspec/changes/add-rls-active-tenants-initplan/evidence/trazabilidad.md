# Trazabilidad SCY-10 — requisito → código → prueba

Verificación: CI sobre el head `02c284a` (merge temporal `674627e` = `02c284a` + base `8bd38ca`); detalle en `evidence/resultado_ciclo_ci.txt`.

Estados separados (AGENTS.md): **implementado** = código en la rama de #218; **verificado** = resultado de CI registrado abajo; **desplegado** = comprobado en Staging/Production. Desplegado: **Staging sí** desde el 10/12/2026 (SDD-048; `evidence/resultado_staging_aplicacion.txt`); Production **no**.

| Requisito / escenario | Código | Prueba | Verificación |
|---|---|---|---|
| SCY-10, miembro activo | `supabase/migrations/20261204130000_*` (políticas `*_select_member`) | `phase80` §1–2 (`supabase/tests/phase80_orders_clients_select_active_tenant_ids.sql`) | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Membresía inactiva o tenant inactivo | ídem + `active_tenant_ids()` | `phase80` §1–2, §4 | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Sin membresía o sin sesión | ídem | `phase80` §1–3 | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Usuario en varios tenants | ídem | `phase80` §1–2 (usuario `b`) | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Una evaluación por sentencia | `ALTER POLICY ... (select public.active_tenant_ids())` | `phase80` §8 (`EXPLAIN`: `InitPlan`, sin `is_tenant_member`) | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Permisos de la función | `CREATE FUNCTION`, `REVOKE`/`GRANT`, poscondiciones | `phase80` §5 (propietario, `SECURITY DEFINER`, `STABLE`, `search_path`, ACL efectiva) y poscondiciones de la migración | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Alcance limitado y reversibilidad | migración y rollback | `phase80` §7; `phase80_..._cycle.sh` pasos 3, 5 y 6 | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Precondiciones no cumplidas | bloque de precondiciones de la migración | `phase80_..._cycle.sh` paso 2 (9 negativas y fallo a mitad de transacción) | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a` |
| Historial de migraciones | cabecera del rollback (D10) | `phase80_..._cycle.sh` pasos 3, 5 y 6 (`migration up`/`repair`) | PASS [run 47203962106](https://github.com/Tecnokaizen/copyflow/actions/runs/47203962106) sobre `02c284a`; ciclo repetido en [run 48564138868](https://github.com/Tecnokaizen/copyflow/actions/runs/48564138868) sobre `b413f07` |

## Staging (desplegado, 10/12/2026)

| Garantía | Comprobación en Staging | Resultado |
|---|---|---|
| Registro en el historial | fila `20261204130000` con el md5 del fichero | OK (96 filas) |
| Equivalencia, aislamiento, revocación, permisos, escritura intacta, InitPlan | phase80 sobre el catálogo real (transacción descartada) | PASS, sin residuos |
| Equivalencia con datos reales | filas visibles de 17 usuarios y uno sin membresía, antes y después | idénticas en los 18 casos |
| Una evaluación por sentencia | `EXPLAIN ANALYZE` de 3 lecturas antes y después | `InitPlan`; 21.487 → 11 ms, 129 → 8,9 ms, 16.062 → 1.525 ms |
| Sin regresión funcional | E2E de Staging antes y después | success / success |

Correspondencia semántica comprobada a mano (SDD-046): el texto de SCY-10 (equivalencia con `is_active_tenant_member`, helper `SECURITY DEFINER`/`STABLE`/propietario/`search_path`/ACL, sin `service_role`, solo dos políticas `SELECT`, reversible, aborto sin cambios parciales) se contrastó con la migración, el rollback y las dos pruebas: cada cláusula tiene una comprobación que falla si la cláusula se incumple. «No query MAY use `service_role`» no es verificable en SQL: se garantiza por diseño (la función y las políticas no introducen ningún uso de `service_role`) y queda cubierta por la regla de revisión de rutas existente, no por una prueba nueva.
