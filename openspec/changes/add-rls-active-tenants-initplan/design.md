## Context

La búsqueda global (#212) lee `orders` con el embed de `clients` bajo RLS (`authenticated`, sin `service_role`, sin RPC). Las políticas `orders_select_member` y `clients_select_member` llaman a `is_tenant_member(tenant_id)` → `is_active_tenant_member(tenant_id)`, `SECURITY DEFINER STABLE`. Al depender del argumento de cada fila, PostgreSQL la evalúa por fila.

## Evidencia

Los guiones y los resultados completos están en `evidence/`. Esta sección recoge las mediciones previas a la implementación (E1–E6), hechas sin migración en un entorno aislado con datos sintéticos o en solo lectura. El estado vigente del change (implementado, verificado y desplegado) está en «Estados», al final de este documento, y no se deduce de esta sección.

### E1. Entorno aislado con tablas persistentes (SDD-043, 03/12/2026)

PostgreSQL 16.15 local (2 vCPU, 8 GB, `shared_buffers` 512 MB, `track_io_timing`), sin conexión con Staging ni Production. Réplica reducida de `orders` y `clients` con los índices reales, la política actual (`is_tenant_member` → `is_active_tenant_member`, `SECURITY DEFINER`, `search_path` vacío) y la política candidata. Datos sintéticos: 5 tenants con el mismo número de pedidos (clientes = 90 % de los pedidos), el usuario de prueba es miembro activo de uno. Rol `authenticated`, `auth.uid()` por `request.jwt.claim.sub`. P = lectura prioritaria; G = lectura general (referencia, título y cliente). Las consultas reproducen la forma de PostgREST (`tenant_id = X`, `or`, embed de clientes, `order by due_at desc nulls last, created_at desc, id limit 21`). p50 / p95 en ms.

| Pedidos por tenant | Política | P | G común | G medio | G raro |
|---|---|---|---|---|---|
| 5.000 (20 rep.) | actual | 249 / 288 | 539 / 577 | 564 / 656 | 508 / 592 |
| 5.000 | InitPlan | 4,8 / 6,0 | 14,6 / 16,7 | 19,1 / 21,7 | 13,7 / 19,4 |
| 15.000 (15 rep.) | actual | 694 / 721 | 1.540 / 1.689 | 1.622 / 1.950 | 1.533 / 1.743 |
| 15.000 | InitPlan | 13,9 / 16,4 | 42,1 / 55,3 | 48,3 / 67,9 | 34,7 / 42,2 |
| 50.000 (3 rep.) | actual | 2.659 / 2.879 | 5.642 / 5.879 | 5.930 / 6.493 | 6.136 / 6.281 |
| 50.000 (10 rep.) | InitPlan | 53,9 / 72,9 | 151 / 187 | 187 / 286 | 123 / 145 |

- `EXPLAIN (ANALYZE, BUFFERS)`, 5.000 pedidos, G común: la política actual muestra `Filter: is_tenant_member(tenant_id)` en `orders` y en `clients` y 35.688 buffers (655 ms en esa ejecución); la candidata muestra `InitPlan 3` y `InitPlan 4` con `tenant_id = ANY($2)` / `ANY($3)`, 1.423 buffers y 16,5 ms. La función se evalúa una vez por sentencia.
- El coste de la política actual es lineal en las filas recorridas del tenant (≈ 0,05 ms por fila en este equipo). Las cifras absolutas dependen del hardware; el cociente entre políticas es lo que se traslada.
- **Escala a Supabase.** En Staging, con tablas temporales, la política actual costó ≈ 0,29 ms por fila y la candidata dio P 138 ms y G 995–1.118 ms a 50.000 por tenant. Con 5.000 pedidos, esa medición fue de 2 a 6 veces más lenta que esta (P 1.458 vs 249; G 2.926 vs 539). Con ese factor, G a 50.000 pedidos podría quedar entre ≈ 0,4 y ≈ 1 s en una instancia de Staging, es decir, **el objetivo de 500 ms a 50.000 pedidos no está demostrado**. A 15.000 (G ≈ 42–68 ms local, ≈ 125 ms en Staging) sí se cumple con margen.

### E2. Equivalencia de seguridad (`evidence/equiv.sh`, resultado en `evidence/resultado_equivalencia.txt`)

Con los 5 tenants de 50.000 pedidos y 45.000 clientes cada uno, las filas visibles por tenant (pedidos y clientes) son idénticas con ambas políticas para: miembro activo de un tenant (solo ve el suyo); miembro de varios tenants con un tenant de membresía inactiva y otro tenant inactivo (ve solo los dos activos); usuario sin membresía; usuario con solo membresía inactiva; sin sesión (`auth.uid()` nulo). Revocación: al desactivar la membresía de un usuario, ambas políticas pasan a 0 filas visibles en la sentencia siguiente. Al desactivar un tenant, ambas dejan de mostrar sus filas. Permisos de `active_tenant_ids()`: `anon` no puede ejecutarla, `authenticated` sí, `SECURITY DEFINER`, `search_path=""`, `STABLE`; `anon` sigue sin acceso a `orders`. Aislamiento multi-tenant: ningún usuario ve filas de un tenant sin membresía activa.

### E3. Índices existentes (`evidence/resultado_indices_existentes.txt`)

Los índices trigram de `clients` están definidos sobre `lower(columna)` y solo se usan con `lower(columna) LIKE '%…%'` (0,11 ms frente a 34 ms). Los filtros de PostgREST (`imatch`, `ilike` sobre la columna) no los usan, de modo que **ninguna reescritura del filtro desde el cliente los aprovecha sin una vista o RPC** (fuera del alcance de este change). `orders.reference` y `orders.title` no tienen índice trigram: el recorrido del tenant es inevitable sin migración. Los índices trigram añadidos en `orders` tampoco se usan (medición previa en Staging con tablas temporales).

### E4. Separación de la lectura general en pedidos y clientes (para #212; sin cambios en este change)

En la prueba con 50.000 pedidos por tenant e InitPlan (`evidence/resultado_separacion_50k.txt`): dividir G en «pedidos» (referencia y título) y «clientes» y fusionar en la aplicación devuelve exactamente el mismo top-21 que la lectura combinada en los 11 términos probados. Es lossless por construcción: el top-k de la unión es el top-k de la unión de los top-k, y la existencia de una fila 21 se conserva (si una lectura trae 21 filas hay más; si ninguna las trae, la unión es el conjunto completo). Como las dos lecturas se lanzan en paralelo, el coste es el máximo de las dos. Añadir el filtro de tenant al embed (`client_search.tenant_id = tenant`, expresable en PostgREST) evita recorrer los clientes de todos los tenants. Mejora del p50 frente a la lectura combinada: garcia 164 → 145 ms, calendario 192 → 113 ms, zxqv 117 → 53 ms, «contacto lopez» 248 → 151 ms (−12 % a −55 %). La ganancia es modesta frente a la de RLS: sin RLS evaluada una vez, la separación no basta.

### E5. Ejecución de 39 s (`evidence/resultado_39s_staging.txt`)

No fue un valor aleatorio. El servidor de Staging registró el plan (`auto_explain`, 17:00:37Z) de esa consulta sobre las tablas `pg_temp`: un **Merge Left Join** que recorre toda la clave primaria de `pg_temp.pc` (≈ 133.000 clientes de todos los tenants, `Filter: tenant_id = ANY(InitPlan 2)`) con acceso aleatorio por UUID sobre una tabla temporal con `temp_buffers` por defecto (8 MB). La unión no tenía filtro de tenant en `pc`, de modo que el planificador no podía acotar los clientes. No hubo otros errores, timeouts ni checkpoints anómalos en ese intervalo. Local: con 150.000 pedidos y 135.000 clientes temporales, 130–270 ms con y sin `ANALYZE` y con `temp_buffers` de 8 MB a 1 GB; el plan Merge Left Join no se reprodujo, de modo que **la causa del cambio de plan sigue sin demostrarse**: lo demostrado es el plan que la produjo. Se descarta como cifra de rendimiento; la medición debe repetirse con tablas persistentes en un entorno de Supabase real y aislado.

## Decisiones

- **D1** Función `public.active_tenant_ids() returns uuid[]` con `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''`: `select coalesce(array_agg(m.tenant_id), '{}') from public.memberships m join public.tenants t on t.id = m.tenant_id where m.user_id = auth.uid() and m.active = true and t.active = true`. Misma lógica que `is_active_tenant_member`, agregada.
- **D2** La política usa `tenant_id = any (((select public.active_tenant_ids()))::uuid[])` (el cast `::uuid[]` es necesario porque el subselect escalar no conserva el tipo para `= any`). El `select` escalar escondido en el subselect obliga a PostgreSQL a evaluar la función una sola vez como initplan. Sin el `select` se evaluaría por fila.
- **D3** `EXECUTE` revocado a `PUBLIC` y concedido a `authenticated`, `postgres` y `service_role`, igual que `is_active_tenant_member`. `anon` queda sin acceso.
- **D4** Solo se cambian las dos políticas de `SELECT`. Las políticas de escritura y las RPC siguen con `is_tenant_member`, porque no leen por fila a gran escala.
- **D5** Alternativas descartadas: (a) índices trigram en `orders`, no usados; (b) `service_role` o RPC propia `SECURITY DEFINER` para la búsqueda, descartado por la orden de no debilitar RLS; (c) subconsulta `exists` correlacionada inline, el planificador la trata como semi-join pero hay que comprobar el plan y no mejora la simplicidad de D2.

- **D8** (implementación, SDD-045; endurecida por SDD-046) La migración usa `ALTER POLICY ... USING (...)` y no `DROP POLICY`/`CREATE POLICY`: conserva nombre, comando, rol y `PERMISSIVE`, no hay instante sin política y no activa la regla de DDL destructivo del guard. Las **precondiciones** se evalúan dentro de la misma transacción y antes de cualquier cambio, de forma segura frente a NULL (`IS DISTINCT FROM`, `NOT FOUND` explícito): cada política debe existir, tener `USING` no nulo igual a `is_tenant_member(tenant_id)` (con o sin esquema, sin espacios ni paréntesis), ser `SELECT`, `PERMISSIVE`, rol `authenticated` y sin `WITH CHECK`; y no puede existir ninguna función `public.active_tenant_ids` (cualquier firma). Si algo no coincide, la migración aborta y no queda ningún cambio. Antes, una comparación con `<>` sobre un `USING` nulo se evaluaba a NULL y no abortaba.
- **D9** (SDD-046) La función se crea con `CREATE FUNCTION`, nunca con `CREATE OR REPLACE`: una función preexistente no se sobrescribe. Las **poscondiciones** (antes del `commit`) verifican propietario `postgres`, `SECURITY DEFINER`, `STABLE`, `search_path` vacío como única configuración, ACL efectiva de `EXECUTE` exactamente `authenticated`, `postgres`, `service_role` (sin `PUBLIC` ni `anon`) y que ambas políticas usan `active_tenant_ids`.
- **D10** (SDD-046) El rollback exige que la función exista (si no, aborta sin cambios), restaura primero las dos políticas, elimina después la función y comprueba el resultado. No toca `supabase_migrations`: en un entorno gestionado con la CLI se ejecuta además `supabase migration repair --status reverted <versión>` (equivale a borrar esa fila de `supabase_migrations.schema_migrations`); sin ese paso `supabase migration up` no reaplicaría la migración. El ciclo completo, con ese tratamiento del historial, se prueba en CI sobre el esquema completo en una base desechable.
- **D6** Alcance inicial limitado a las dos políticas de `SELECT` que lee la búsqueda (`orders`, `clients`). Cualquier ampliación a otras tablas con `is_tenant_member` exige otro change.
- **D7** Recomendación para #212, sin migración: separar G en lecturas de pedidos y de clientes, y filtrar el embed por tenant. No sustituye a D1/D2.

## Riesgos y preguntas abiertas

- **R1** A 50.000 pedidos por tenant el objetivo de 500 ms para G no está demostrado (E7: en Staging, con la migración aplicada, una búsqueda por expresión regular sobre 45.370 clientes tarda ≈ 1,5 s): local 123–286 ms, pero con el factor observado frente a Staging podría estar entre ≈ 0,4 y ≈ 1 s. Por ahora no se crea otro proyecto Supabase para medirlo (SDD-047, tarea 2.1b): el umbral sigue sin acreditar y #212 sigue en NO-GO hasta medirlo en un entorno representativo. Si no se alcanza, otro change para el plan de la búsqueda (vista o RPC con `lower(columna) LIKE` sobre los índices trigram existentes, o columna normalizada) antes de prometer ese volumen. Hasta 15.000 pedidos por tenant la medida cumple con margen.
- **R2** Falta medir el p95 del endpoint completo (autenticación, red, PostgREST, `mergeSearchResults`) con carga representativa; no es posible en el entorno aislado local. Hasta entonces #212 sigue en NO-GO.
- **R4** La causa del cambio de plan que produjo los 39 s no está demostrada (E5); el riesgo de un plan con recorrido completo de `clients` existe mientras el embed no filtre por tenant.
- **R3** Cambiar políticas de `orders` afecta a todas las lecturas de la tabla: la prueba SQL de equivalencia y el release gate completo en Staging son obligatorios antes de pedir Production.

### E6. Contraste con las definiciones reales (Staging, solo lectura, 03/12/2026)

`orders_select_member` y `clients_select_member`: `SELECT`, `PERMISSIVE`, rol `{authenticated}`, `qual = is_tenant_member(tenant_id)`. Políticas de `orders` y de `clients`: exactamente `*_insert_operator`, `*_select_member` y `*_update_operator`. `is_tenant_member` e `is_active_tenant_member`: `SECURITY DEFINER`, `STABLE`, `search_path` vacío, ACL `postgres`/`authenticated`/`service_role`. Sin membresías duplicadas por (tenant, usuario). `active_tenant_ids` no existe en Staging.

## Migración (implementada; verificada en CI; aplicada en Staging el 10/12/2026; no aplicada en Production)

- `supabase/migrations/20261204130000_orders_clients_select_active_tenant_ids_v1.sql`: una transacción con `lock_timeout` de 5 s, precondiciones (D8), `CREATE FUNCTION public.active_tenant_ids()` (D9), `REVOKE` a `PUBLIC` y `anon`, `GRANT EXECUTE` a `authenticated`, `postgres` y `service_role`, dos `ALTER POLICY`, y poscondiciones (D9).
- `supabase/rollbacks/20261204130000_orders_clients_select_active_tenant_ids_v1.sql` (D10).
- `supabase/tests/phase80_orders_clients_select_active_tenant_ids.sql` (rollback-only, job Database): equivalencia con `is_active_tenant_member`, aislamiento, revocación de membresía y de tenant, propietario/`SECURITY DEFINER`/`STABLE`/`search_path`/ACL efectiva, conjunto exacto de políticas con escritura intacta, `anon` sin lectura y `InitPlan` en `EXPLAIN`.
- `supabase/tests/phase80_orders_clients_select_active_tenant_ids_cycle.sh` (último paso del job Database): sobre el esquema completo, 1) `supabase db reset --version <anterior>` y captura de las definiciones originales (todas las políticas de `orders` y `clients` con `USING` y `WITH CHECK`, función ausente, `is_tenant_member`/`is_active_tenant_member` y flags de RLS); 2) pruebas negativas: política inexistente (orders y clients), `USING` nulo, definición distinta (orders y clients), roles distintos, comando distinto, función preexistente, sobrecarga preexistente y fallo a mitad de transacción por `lock_timeout`, cada una con comparación antes/después que demuestra que no quedan cambios parciales y restauración exacta; 3) `supabase migration up` (registra el historial) y comparación: solo cambian las dos políticas `SELECT`; 4) phase80; 5) rollback + `migration repair --status reverted`: definiciones idénticas a las originales y función y fila de historial ausentes, y un segundo rollback aborta sin cambios; 6) reaplicación con `migration up`: estado idéntico al de 3); 7) phase80 otra vez.

Procedimiento de aplicación (cada paso requiere su autorización; 1 y 2 ejecutados el 10/12/2026 con SDD-048, ver `evidence/resultado_staging_aplicacion.txt`): 1) release gate completo en verde sobre el SHA a promover; 2) aplicar en Staging, repetir phase80 y los E2E y el `EXPLAIN` allí (tarea 4.3b); 3) backup B1.3 de menos de 2 h y autorización independiente de Ruben; 4) aplicar en Production y verificar en solo lectura (políticas con `active_tenant_ids`, función sin EXECUTE para `anon`, propietario y ACL). Rollback: ejecutar el script de rollback en la misma base y reparar el historial con la versión que figure en `supabase_migrations.schema_migrations` de ese entorno; es transaccional y no toca datos.

## Revisión y autorización

- **N1 (arquitecto), SDD-047, 10/12/2026:** revisión favorable condicionada del candidato corregido `7cf45bc`, con código, CI y log `SCY10-CYCLE: PASS` verificados directamente en GitHub. Condiciones previas a aplicar: corregir la contradicción inicial de este documento sobre el estado de implementación, actualizar la tarea 2.1b (no crear otro proyecto Supabase por ahora), confirmar SHA y CI verde, verificar catálogo, permisos, definiciones e historial de Staging y comprobar que no hay otras migraciones pendientes.
- **N2 (Ruben), SDD-048, 10/12/2026:** autorización expresa para aplicar **solo** `20261204130000_orders_clients_select_active_tenant_ids_v1.sql` en Supabase Staging (`gestcopy-staging`), validar (phase80, `EXPLAIN ANALYZE`, E2E de regresión) y, si falla una garantía, ejecutar el rollback y reparar el historial. No autoriza el merge, Production, el ciclo destructivo de CI en Staging ni ampliar el alcance. #212 sigue en NO-GO.

## Estados (SDD-046)

- **Implementado:** migración, rollback, phase80, ciclo de CI y artefactos OpenSpec, en la rama de #218.
- **Verificado:** solo lo que `evidence/trazabilidad.md` y la matriz de `platform-security` registran con el SHA y el run de CI; lo pendiente figura como pendiente en `tasks.md`.
- **Desplegado:** Staging sí, desde el 10/12/2026 (~14:17Z): `20261204130000` aplicada con su fila de historial, phase80 en PASS, equivalencia idéntica sobre los datos reales, `InitPlan` en `EXPLAIN ANALYZE` y E2E en verde (`evidence/resultado_staging_aplicacion.txt`). Production: no (no autorizado).

### E7. Staging con la migración aplicada (SDD-048, 10/12/2026)

Mismas consultas y usuarios antes y después. Recuento de los 45.370 clientes de `e2e-import`: 21.487 ms y 186.151 buffers con `Filter: is_tenant_member(tenant_id)`, frente a 11 ms y 4.032 buffers con `Index Cond: tenant_id = ANY ((InitPlan 1).col1)`. Búsqueda de pedidos con cliente en `e2e`: 129 → 8,9 ms, con el `Merge Left Join` acotado por tenant en ambos lados. Búsqueda de clientes por expresión regular en 45.370 filas: 16.062 → 1.525 ms. El coste restante ya no es RLS sino la expresión regular sobre todas las filas del tenant (E3), lo que confirma R1: sin un predicado que use los índices trigram, la lectura general sobre clientes no alcanza 500 ms a ese volumen.
