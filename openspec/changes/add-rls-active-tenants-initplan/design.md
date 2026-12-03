## Context

La búsqueda global (#212) lee `orders` con el embed de `clients` bajo RLS (`authenticated`, sin `service_role`, sin RPC). Las políticas `orders_select_member` y `clients_select_member` llaman a `is_tenant_member(tenant_id)` → `is_active_tenant_member(tenant_id)`, `SECURITY DEFINER STABLE`. Al depender del argumento de cada fila, PostgreSQL la evalúa por fila.

## Evidencia (SDD-042, 03/12/2026, Staging, solo objetos `pg_temp`, sin migraciones ni cambios en políticas reales)

Método: transacción con `statement_timeout`/`lock_timeout`, tablas temporales con la forma de `orders`/`clients`, 3 tenants sintéticos por escenario (solo uno con membresía del usuario de prueba), rol `authenticated`, `auth.uid()` fijado por `request.jwt.claim.sub`, todo revertido con `raise exception`. P = lectura prioritaria (referencia exacta/sufijo), G = lectura general (referencia/título/cliente con `~*`). Cada cifra es la mediana de las repeticiones del escenario.

| Escenario | Pedidos por tenant | P | G común | G raro |
|---|---|---|---|---|
| RLS actual (`is_tenant_member` por fila) | 5.000 | 1.458 ms | 2.926 ms | 2.914 ms |
| RLS actual + índice trigram en `orders` | 5.000 | 1.438 ms | 2.927 ms | 2.905 ms |
| Sin RLS (referencia) | 5.000 | 8–10 ms | 44 ms | — |
| Pertenencia evaluada una vez (initplan) | 5.000 | 9 ms | 41 ms | 29 ms |
| Pertenencia evaluada una vez | 15.000 | 24 ms | ≈125 ms | 92 ms |
| Pertenencia evaluada una vez | 50.000 | 138 ms | 1.118 ms | 995 ms |

- Coste por fila de la función actual: ≈0,29–0,35 ms; la lectura es lineal en las filas recorridas.
- Los índices trigram sobre `orders` no se usan: el `OR` entre columnas de `orders` y del cliente embebido fuerza el recorrido por el índice de `tenant_id`.
- Con la pertenencia evaluada una vez, 5.000 y 15.000 quedan al nivel de «sin RLS».
- Con 50.000 pedidos por tenant, G queda en ≈1 s aunque se evalúe la membresía una vez: el coste ya no es de RLS sino del plan de búsqueda. En G común hubo una ejecución de 39 s atribuida a la caché de tablas temporales (`temp_buffers`); las tablas temporales sesgan los resultados de E/S, por lo que 50.000 debe repetirse con tablas reales de un entorno desechable antes de afirmar nada.
- Volumen real de SUR4 (consulta agregada de solo lectura en Production, autorizada por Ruben): 399 pedidos y 356 clientes; 0 referencias fuera de formato, 0 solo dígitos. Con la política actual el coste estimado es ≈120 ms (P) y ≈230 ms (G): dentro de 500 ms hoy, y se rebasa a partir de unos 860 pedidos recorridos.
- Equivalencia de la política alternativa (tablas emuladas): miembro activo, membresía inactiva, sin membresía, varios tenants con mezcla de activos/inactivos, tenant inactivo y sin sesión (`auth.uid()` nulo) devuelven el mismo conjunto de tenants que `is_active_tenant_member`. Aislamiento verificado con 3 tenants sintéticos.

## Decisiones

- **D1** Función `public.active_tenant_ids() returns uuid[]` con `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''`: `select coalesce(array_agg(m.tenant_id), '{}') from public.memberships m join public.tenants t on t.id = m.tenant_id where m.user_id = auth.uid() and m.active = true and t.active = true`. Misma lógica que `is_active_tenant_member`, agregada.
- **D2** La política usa `tenant_id = any ((select public.active_tenant_ids()))`. El `select` escalar escondido en el subselect obliga a PostgreSQL a evaluar la función una sola vez como initplan. Sin el `select` se evaluaría por fila.
- **D3** `EXECUTE` revocado a `PUBLIC` y concedido a `authenticated`, `postgres` y `service_role`, igual que `is_active_tenant_member`. `anon` queda sin acceso.
- **D4** Solo se cambian las dos políticas de `SELECT`. Las políticas de escritura y las RPC siguen con `is_tenant_member`, porque no leen por fila a gran escala.
- **D5** Alternativas descartadas: (a) índices trigram en `orders`, no usados; (b) `service_role` o RPC propia `SECURITY DEFINER` para la búsqueda, descartado por la orden de no debilitar RLS; (c) subconsulta `exists` correlacionada inline, el planificador la trata como semi-join pero hay que comprobar el plan y no mejora la simplicidad de D2.

## Riesgos y preguntas abiertas

- **R1** A 50.000 pedidos por tenant el objetivo de 500 ms para G no está demostrado ni con esta política. Se necesita medir con tablas reales y, si no se alcanza, abrir otro change para el plan de la búsqueda (por ejemplo columna normalizada de texto con índice) antes de prometer ese volumen. El objetivo actual (≤ 15.000) sí se cumple en las medidas.
- **R2** Los datos sintéticos están en tablas temporales; falta repetir el benchmark con tablas reales en un entorno desechable y medir el p95 del endpoint completo (autenticación, red, `mergeSearchResults`) con carga representativa. Hasta entonces, #212 sigue en NO-GO.
- **R3** Cambiar políticas de `orders` afecta a todas las lecturas de la tabla: la prueba SQL de equivalencia y el release gate completo en Staging son obligatorios antes de pedir Production.

## Migración (propuesta, sin aplicar)

Una transacción: crear la función, `REVOKE`/`GRANT`, `DROP POLICY` y `CREATE POLICY` de `orders_select_member` y `clients_select_member`. Rollback: recrear ambas políticas con `public.is_tenant_member(tenant_id)` y `DROP FUNCTION public.active_tenant_ids()`.
