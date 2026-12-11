Sin tareas de migración: el change no tiene migración. Cada commit referencia el ID de requisito. Implementación autorizada por Ruben (bloque M-B, 02/12/2026), sujeta a revisión arquitectónica y CI verde; sin migraciones, RPC ni cambios de infraestructura. La puerta 1.1 va primero.

## 1. Puerta de verificación y lógica pura (ORD-09, ORD-10, ORD-12)

- [x] 1.1 Puerta previa: ampliar `lib/orders/list-search.postgrest-harness.test.ts` (o un fichero hermano) con el embed `client_search:clients()` filtrado por `client_search.or=(name, company_name, contact_name, email, phone…)` con el patrón de teléfono, el `or` de primer nivel con `client_search.not.is.null`, las regex de la lectura P (`^ref$` y `-0*N$`, incluido `000217` contra `SUR4-0217` y `SUR4-10217`), teléfono con separadores y prefijos (`+34`, `0034`, paréntesis, puntos), el caso `+34 600 12 34 56` que no devuelve `700 12 34 56`, el alcance de las búsquedas parciales, P saturada sin referencia igual, el formato de las referencias y su no modificabilidad, caracteres especiales y pedidos archivados, contra Supabase local. Verificación: el harness pasa; si no puede demostrarse una solución fiable sin migración, detener la implementación y presentar alternativas al arquitecto, sin introducir RPC ni migración — **Pasa en CI**: `lib/orders/global-search.postgrest-harness.test.ts` contra PostgREST y esquema real con JWT de usuario (27 pruebas, 0 fallos; [run 47145914845](https://github.com/Tecnokaizen/copyflow/actions/runs/47145914845/job/144393759641), `eda7c8a`, con el caso `+34 600 12 34 56` frente a `700 12 34 56`; la ejecución anterior, 24/24 sobre `bf8ff26`, es de la versión previa a la corrección de teléfono). Workflow `orders-search-postgrest.yml`, `ORDERS_SEARCH_REQUIRE=1`. Sin RPC ni migración
- [x] 1.2 Reconfirmar contra `main` los números provisionales (ORD-09..14, OQ-39, `phase79`) y el estado de las PR #204, #206, #209, #159 y #160. Verificación: nota en la PR de implementación — Reconfirmado el 03/12/2026 contra `main` `ab63db2` y las PR abiertas (#204, #206, #208, #209, #160, #213): ORD-09…ORD-14, OQ-39 y `phase79` siguen libres; #208 usa `phase73`, #206 usa OQ-38 y `phase78`
- [x] 1.3 Crear `lib/orders/global-search.ts` (servidor) y `lib/orders/global-search-ui.ts` (controlador puro del diálogo: estados, espera, descarte de respuestas, atajo y navegación por teclado). `global-search.ts` reutiliza `normalizeOrdersListQuery`, `escapeRegexLiteral` y `quotePostgrestFilterValue` de `lib/orders/list-search.ts` y aporta validación 2–80, patrones de la lectura P, constructor del patrón de teléfono (`phoneSearchDigits`: `+34`/`0034` con número español completo → número nacional; el resto, tal como se escribe; mínimo de 4 dígitos, según design.md §3) y `mergeSearchResults` (unión sin duplicados, orden, corte a 20 y `has_more` exacto sobre la unión). Verificación: `npx tsx --test lib/orders/global-search.test.ts lib/orders/global-search-ui.test.ts` en verde
- [x] 1.4 Confirmar que `lib/orders/list-search.ts` y `GET /api/orders` no cambian de comportamiento. Verificación: `lib/orders/list-search.test.ts` y `list-search.postgrest-harness.test.ts` en verde sin modificar los existentes

## 2. Ruta API (ORD-09, ORD-11, ORD-12)

- [x] 2.1 Crear `app/api/orders/search/route.ts` (GET): `requireCurrentAccess`, `canReadOperationalOverview`, tenant de `access.context`, `createClient()` de `lib/supabase/server.ts`, las lecturas P y G de design.md §3 con `.eq("tenant_id", …)`, respuesta `{ results, has_more }` con `operationalJson`. Verificación: `npm run build` y pruebas del grupo 4 — Lectura extraída a `lib/orders/global-search-query.ts` (`runGlobalSearch`), compartida por la ruta y el harness. `npm run build` en verde en CI ([run 46992641219](https://github.com/Tecnokaizen/copyflow/actions/runs/46992641219/job/143863497340); en el entorno de desarrollo falla por Google Fonts, igual que en `main`)
- [x] 2.2 Comprobar que la ruta pasa `ci/release-gate/api-route-guards.test.ts` sin excepción nueva. Verificación: `npx tsx --test ci/release-gate/api-route-guards.test.ts`

## 3. Interfaz (ORD-13, ORD-14)

- [ ] 3.1 Crear `components/orders/global-search/global-order-search-dialog.tsx` (`<dialog>` + `showModal()`, combobox/listbox, espera de 250 ms, `AbortController`, estados de carga, error con reintento y vacío, región `aria-live`, pantalla completa por debajo de `sm`). Verificación: pruebas del grupo 4 y revisión manual en 360 px — Componente escrito y probado con marcado y controlador; la revisión manual a 360 px queda en la tarea 6.3
- [x] 3.2 Añadir en `components/app-nav.tsx` el botón «Buscar» (solo con `ready` y `canReadOperationalOverview`) y el listener Ctrl+K / Cmd+K en `AppNavContent`. Verificación: pruebas del grupo 4 y `npm run lint`

## 4. Pruebas (una por escenario)

ORD-09
- [x] 4.1 «Teléfono con separadores»: `lib/orders/global-search.test.ts` (patrón) y `supabase/tests/phase79_orders_global_search.sql` (`600 12 34 56` ↔ `600-123-456` con el operador `~*` que genera `imatch`)
- [x] 4.2 «Prefijo internacional en la consulta»: `global-search.test.ts` (`+34 600 12 34 56` genera un único patrón, el del número nacional `600123456`) y `phase79_orders_global_search.sql` (cliente guardado como `600 12 34 56` encontrado)
- [x] 4.3 «Prefijo internacional guardado»: `phase79_orders_global_search.sql`, cliente guardado como `+34 600-123-456` encontrado con `600 12 34 56`
- [x] 4.4 «Prefijo con 00 y separadores»: `global-search.test.ts` (`(0034) 600 12 34 56` se normaliza a `600123456`; `0044…` y `34600123456` sin `+` ni `00` no se normalizan; mínimo de 4 dígitos) y `phase79_orders_global_search.sql` (`+34600123456` y `0034 600.12.34.56` encontrados)
- [x] 4.5 «Pedido archivado»: `lib/orders/global-search-route.test.ts`, la lectura G no aplica filtro de archivado y el resultado lleva `archived: true`
- [x] 4.6 «Email parcial»: `phase79_orders_global_search.sql`, un fragmento de email devuelve los pedidos del cliente
- [x] 4.7 «Cliente dado de baja»: `phase79_orders_global_search.sql`, un pedido de un cliente inactivo se encuentra por el nombre del cliente
- [x] 4.8 «Caracteres especiales»: `global-search.test.ts` (escape de `% * ( ) , \`) y harness PostgREST de la tarea 1.1, sin error y sin coincidencias ajenas — `global-search.test.ts` y harness PostgREST en verde (CI, tarea 1.1)

ORD-10
- [x] 4.9 «Referencia exacta»: `global-search.test.ts`, `sur4-0217` ordena `SUR4-0217` primero frente a coincidencias de título
- [x] 4.10 «Solo el número»: `global-search.test.ts`, `217` y `0217` ponen `SUR4-0217` delante de coincidencias por título o cliente y no seleccionan `SUR4-10217`
- [x] 4.11 «Ceros de más»: `global-search.test.ts` (regex `-0*217$` desde `000217`) y harness de la tarea 1.1 contra `SUR4-0217` y `SUR4-10217` — `global-search.test.ts` y harness PostgREST en verde (CI, tarea 1.1)
- [x] 4.12 «Número abreviado con competidoras»: `global-search-route.test.ts`, 25 filas de G con título `217` y la prioritaria → `SUR4-0217` primero y `has_more: true`
- [x] 4.13 «Prioritaria fuera de la general»: `global-search-route.test.ts`, P devuelve `SUR4-0217` y G 21 filas que no la incluyen → primera de 20 y `has_more: true`; `global-search.test.ts` sobre `mergeSearchResults` con `P ⊄ G`
- [x] 4.14 «Saturación de la lectura prioritaria»: `global-search-route.test.ts`, P devuelve 21 filas de varios prefijos con el mismo número → siempre dos lecturas, 20 resultados y `has_more: true`; el harness y `phase79` comprueban que el formato `PREFIJO-NNNN` y la no modificabilidad de `orders.reference` hacen inalcanzable una referencia igual a una consulta solo de dígitos (design.md §3)
- [x] 4.15 «Exacta con muchas coincidencias»: `global-search-route.test.ts`, con más de 20 coincidencias de título la referencia exacta (lectura P) encabeza los 20 resultados
- [x] 4.16 «Sin duplicados»: `global-search.test.ts`, un pedido presente en P y en G aparece una vez y cuenta una vez para `has_more`

ORD-11
- [x] 4.17 «Referencia de otro tenant»: `phase79_orders_global_search.sql`, dos tenants y usuarios sintéticos (`pg_temp.as_user`), el usuario de A no obtiene el pedido de B
- [x] 4.18 «Tenant en la petición»: `global-search-route.test.ts`, un parámetro `tenant_id`/`tenant` ajeno no altera el `eq("tenant_id")`, que siempre es el de la sesión
- [x] 4.19 «Teléfono de un cliente ajeno»: `phase79_orders_global_search.sql`, el teléfono de un cliente de B no devuelve clientes ni pedidos al usuario de A; también con membresía inactiva
- [x] 4.20 «Miembro de dos tenants»: `phase79_orders_global_search.sql` y `global-search-route.test.ts`, con membresía activa en A y B y sesión en A, ni la referencia ni el teléfono de B devuelven resultados porque toda lectura (P, G y la adicional) lleva `eq("tenant_id", A)`
- [x] 4.21 «Sin sesión o sin membresía»: `global-search-route.test.ts`, 401/403/503 de `requireCurrentAccess` antes de cualquier lectura; prueba estática de que la ruta no importa `lib/supabase/admin` ni usa la clave de servicio
- [x] 4.22 «Datos de contacto»: `global-search-route.test.ts`, el select cerrado y la respuesta no contienen `phone` ni `email`

ORD-12
- [x] 4.23 «Consulta corta»: `global-search-route.test.ts`, `q` de 1 carácter → 400 `query_too_short` sin llamadas al cliente Supabase
- [x] 4.24 «Cero coincidencias»: `global-search-route.test.ts` y `global-search.test.ts`, P y G vacías → `results: []` y `has_more: false`
- [x] 4.25 «Justo veinte coincidencias»: `global-search-route.test.ts` y `global-search.test.ts`, 20 pedidos distintos → 20 resultados y `has_more: false`
- [x] 4.26 «Justo veintiuna coincidencias»: `global-search-route.test.ts` y `global-search.test.ts`, 21 pedidos distintos → 20 resultados y `has_more: true`
- [x] 4.27 «Muchas coincidencias»: `global-search-route.test.ts`, 30 filas simuladas → 20 resultados y `has_more: true`
- [x] 4.28 «Unión de lecturas»: `global-search.test.ts`, P devuelve 15 filas y G 10 filas distintas, ninguna saturada → 20 resultados con las 15 de P primero y `has_more: true`
- [x] 4.29 «Consulta larga»: `global-search.test.ts`, una consulta de más de 80 caracteres se recorta a 80
- [x] 4.30 «Escritura rápida»: `lib/orders/global-search-ui.test.ts` sobre el controlador puro del diálogo (el proyecto no usa jsdom) con temporizador simulado de `node:test`: solo se envía la última consulta y una respuesta tardía no sustituye a la actual

ORD-13
- [ ] 4.31 «Atajo desde otra pantalla»: `global-search-ui.test.ts` sobre el predicado del atajo (Ctrl+K y Cmd+K abren; con Alt/Shift o en composición IME no) y E2E Staging (Playwright del harness) desde `/clients`: la URL no cambia — Predicado del atajo en verde; E2E escrito en `flowSearch` (`e2e/staging/run.ts`), ejecución en Staging pendiente
- [ ] 4.32 «Selección de un resultado»: E2E Staging, elegir un resultado abre `/orders/{id}` y el diálogo se cierra — E2E escrito (`flowSearch`), ejecución en Staging pendiente
- [ ] 4.33 «Cerrar sin elegir»: E2E Staging, Escape cierra el diálogo y `document.activeElement` vuelve a ser el botón «Buscar» — E2E escrito (`flowSearch`), ejecución en Staging pendiente
- [x] 4.34 «Sin permiso»: `global-search-ui.test.ts`, el predicado del atajo y la visibilidad del botón dependen de `canReadOperationalOverview(role)`

ORD-14
- [x] 4.35 «Carga»: `global-search-ui.test.ts`, el estado de carga es distinto del estado vacío
- [x] 4.36 «Error del servidor»: `global-search-ui.test.ts`, una respuesta 500 lleva al estado de error con reintento y conserva la consulta
- [x] 4.37 «Sin resultados»: `global-search-ui.test.ts` y marcado con `renderToStaticMarkup`, el estado vacío muestra el mensaje y la región `aria-live` anuncia 0 resultados
- [ ] 4.38 «Teclado»: `global-search-ui.test.ts` (flechas mueven el resaltado con tope en los extremos, Enter devuelve el `id` resaltado) y E2E Staging con teclado solo — Controlador en verde; E2E con teclado escrito (`flowSearch`), ejecución en Staging pendiente
- [ ] 4.39 «Pantalla de móvil»: E2E Staging con viewport de 360 px, sin desplazamiento horizontal y resultados seleccionables — E2E a 360 px escrito (`flowSearch`), ejecución en Staging pendiente

Permisos y privacidad
- [x] 4.41 Permisos por rol: `global-search-route.test.ts`, los cinco roles de membresía reciben resultados y el resto de casos (sin sesión, sin membresía) no; `global-search-ui.test.ts` comprueba botón y atajo solo con `canReadOperationalOverview`
- [x] 4.42 Privacidad de logs: `global-search-route.test.ts`, la ruta no escribe el texto buscado en `console` ni en el cuerpo de los errores
- [x] 4.43 «Prefijo sin falsos positivos» y alcance de las búsquedas parciales: `global-search.test.ts`, `global-search.postgrest-harness.test.ts` y `phase79_orders_global_search.sql`; `+34 600 12 34 56` no devuelve `700 12 34 56`; parcial `12 34 5` sí encuentra `600 12 34 56`; parcial con prefijo `+34 600` solo encuentra teléfonos guardados con prefijo; otros países solo tal como se escriben

Integración en CI
- [x] 4.40 Añadir `phase79_orders_global_search` al job Database de `.github/workflows/release-gate.yml`. Verificación: `ci/release-gate/db-suite-coverage.test.ts` en verde

## 5. E2E Staging

- [ ] 5.1 Escenario E2E en `e2e/staging/` con el tenant de pruebas sintético (nunca DEMO como tenant de trabajo): búsqueda por referencia, número, teléfono y email, archivado visible, y control negativo obligatorio con un pedido sintético de otro tenant de Staging fijado en `foreign-fixtures.ts`. Verificación: ejecución registrada en la matriz — **Escrito** en `e2e/staging/run.ts` (`flowSearch`) y `e2e/staging/orders-search.ts` con el fixture ajeno `DEMO-0001` del tenant `demo` (verificado en Staging, solo lectura, 03/12/2026); ejecución en Staging pendiente

## 6. Verificación y cierre

- [x] 6.1 `npx tsx --test`, `npm run lint`, `npm run build` y `npm run spec:validate` en verde en la PR de implementación — App (tests, lint, tsc, build), Database, Specs y puerta PostgREST en verde sobre `bf8ff26` ([run 46992641219](https://github.com/Tecnokaizen/copyflow/actions/runs/46992641219/job/143863497340))
- [ ] 6.2 Medir el p95 de `GET /api/orders/search` con el método de design.md («Método de medición del p95»); si supera 500 ms en algún tipo de consulta, registrar la necesidad de índices en `docs/sdd-baseline/open-questions.md` (change aparte con migración, M-C)
- [ ] 6.3 Revisión manual de accesibilidad: teclado completo, lector de pantalla (recuento anunciado) y 360 px
- [x] 6.4 Registrar en `docs/sdd-baseline/open-questions.md` la pregunta sobre el acceso de `staff` a archivados con el número libre en ese momento (OQ-39 provisional) y, como última tarea, actualizar `docs/sdd-baseline/evidence/orders-core.md` con ORD-09…ORD-14 (aprobación, implementación, verificación y columna de disponibilidad por entorno) — Hecho en esta PR: OQ-39 en `open-questions.md` y ORD-09…ORD-14 en `evidence/orders-core.md` (estado «implementado en la rama, sin desplegar»; la verificación pasa a PASS solo con la ejecución de CI y Staging registrada)

## Workflow follow-up

- Archivar el change en la misma PR que el código, con `tasks.md` completo y la matriz actualizada; revisar el `Purpose` de `orders-core` para incluir la consulta.
- Disponibilidad en Production solo tras el despliegue normal, registrada en la matriz.
