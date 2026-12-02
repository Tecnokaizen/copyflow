Sin tareas de migración: el change no tiene migración. Cada commit referencia el ID de requisito. Implementación autorizada por Ruben (bloque M-B, 02/12/2026), sujeta a revisión arquitectónica y CI verde; sin migraciones, RPC ni cambios de infraestructura. La puerta 1.1 va primero.

## 1. Puerta de verificación y lógica pura (ORD-09, ORD-10, ORD-12)

- [ ] 1.1 Puerta previa: ampliar `lib/orders/list-search.postgrest-harness.test.ts` (o un fichero hermano) con el embed `client_search:clients()` filtrado por `client_search.or=(name, company_name, contact_name, email, phone…)` con hasta cuatro patrones de teléfono, el `or` de primer nivel con `client_search.not.is.null`, las regex de la lectura P (`^ref$` y `-0*N$`, incluido `000217` contra `SUR4-0217` y `SUR4-10217`), teléfono con separadores y prefijos (`+34`, `0034`, paréntesis, puntos), caracteres especiales y pedidos archivados, contra Supabase local. Verificación: el harness pasa; si no puede demostrarse una solución fiable sin migración, detener la implementación y presentar alternativas al arquitecto, sin introducir RPC ni migración
- [ ] 1.2 Reconfirmar contra `main` los números provisionales (ORD-09..14, OQ-39, `phase79`) y el estado de las PR #204, #206, #209, #159 y #160. Verificación: nota en la PR de implementación
- [ ] 1.3 Crear `lib/orders/global-search.ts` (servidor) y `lib/orders/global-search-ui.ts` (controlador puro del diálogo: estados, espera, descarte de respuestas, atajo y navegación por teclado). `global-search.ts` reutiliza `normalizeOrdersListQuery`, `escapeRegexLiteral` y `quotePostgrestFilterValue` de `lib/orders/list-search.ts` y aporta validación 2–80, patrones de la lectura P, constructor de patrones de teléfono (`T1…T4`, prefijos internacionales y mínimos de 4 y 6 dígitos según design.md §3) y `mergeSearchResults` (unión sin duplicados, orden, corte a 20 y `has_more` exacto sobre la unión). Verificación: `npx tsx --test lib/orders/global-search.test.ts lib/orders/global-search-ui.test.ts` en verde
- [ ] 1.4 Confirmar que `lib/orders/list-search.ts` y `GET /api/orders` no cambian de comportamiento. Verificación: `lib/orders/list-search.test.ts` y `list-search.postgrest-harness.test.ts` en verde sin modificar los existentes

## 2. Ruta API (ORD-09, ORD-11, ORD-12)

- [ ] 2.1 Crear `app/api/orders/search/route.ts` (GET): `requireCurrentAccess`, `canReadOperationalOverview`, tenant de `access.context`, `createClient()` de `lib/supabase/server.ts`, las lecturas P y G de design.md §3 con `.eq("tenant_id", …)`, respuesta `{ results, has_more }` con `operationalJson`. Verificación: `npm run build` y pruebas del grupo 4
- [ ] 2.2 Comprobar que la ruta pasa `ci/release-gate/api-route-guards.test.ts` sin excepción nueva. Verificación: `npx tsx --test ci/release-gate/api-route-guards.test.ts`

## 3. Interfaz (ORD-13, ORD-14)

- [ ] 3.1 Crear `components/orders/global-search/global-order-search-dialog.tsx` (`<dialog>` + `showModal()`, combobox/listbox, espera de 250 ms, `AbortController`, estados de carga, error con reintento y vacío, región `aria-live`, pantalla completa por debajo de `sm`). Verificación: pruebas del grupo 4 y revisión manual en 360 px
- [ ] 3.2 Añadir en `components/app-nav.tsx` el botón «Buscar» (solo con `ready` y `canReadOperationalOverview`) y el listener Ctrl+K / Cmd+K en `AppNavContent`. Verificación: pruebas del grupo 4 y `npm run lint`

## 4. Pruebas (una por escenario)

ORD-09
- [ ] 4.1 «Teléfono con separadores»: `lib/orders/global-search.test.ts` (patrón) y `supabase/tests/phase79_orders_global_search.sql` (`600 12 34 56` ↔ `600-123-456` con el operador `~*` que genera `imatch`)
- [ ] 4.2 «Prefijo internacional en la consulta»: `global-search.test.ts` (la consulta `+34 600 12 34 56` genera `T1` y `T2`) y `phase79_orders_global_search.sql` (cliente guardado como `600 12 34 56` encontrado)
- [ ] 4.3 «Prefijo internacional guardado»: `phase79_orders_global_search.sql`, cliente guardado como `+34 600-123-456` encontrado con `600 12 34 56`
- [ ] 4.4 «Prefijo con 00 y separadores»: `global-search.test.ts` (`(0034) 600 12 34 56` pierde el marcador `00` y los separadores; se rechaza un patrón con menos de 6 dígitos) y `phase79_orders_global_search.sql` (`+34600123456` y `0034 600.12.34.56` encontrados)
- [ ] 4.5 «Pedido archivado»: `lib/orders/global-search-route.test.ts`, la lectura G no aplica filtro de archivado y el resultado lleva `archived: true`
- [ ] 4.6 «Email parcial»: `phase79_orders_global_search.sql`, un fragmento de email devuelve los pedidos del cliente
- [ ] 4.7 «Cliente dado de baja»: `phase79_orders_global_search.sql`, un pedido de un cliente inactivo se encuentra por el nombre del cliente
- [ ] 4.8 «Caracteres especiales»: `global-search.test.ts` (escape de `% * ( ) , \`) y harness PostgREST de la tarea 1.1, sin error y sin coincidencias ajenas

ORD-10
- [ ] 4.9 «Referencia exacta»: `global-search.test.ts`, `sur4-0217` ordena `SUR4-0217` primero frente a coincidencias de título
- [ ] 4.10 «Solo el número»: `global-search.test.ts`, `217` y `0217` ponen `SUR4-0217` delante de coincidencias por título o cliente y no seleccionan `SUR4-10217`
- [ ] 4.11 «Ceros de más»: `global-search.test.ts` (regex `-0*217$` desde `000217`) y harness de la tarea 1.1 contra `SUR4-0217` y `SUR4-10217`
- [ ] 4.12 «Número abreviado con competidoras»: `global-search-route.test.ts`, 25 filas de G con título `217` y la prioritaria → `SUR4-0217` primero y `has_more: true`
- [ ] 4.13 «Prioritaria fuera de la general»: `global-search-route.test.ts`, P devuelve `SUR4-0217` y G 21 filas que no la incluyen → primera de 20 y `has_more: true`; `global-search.test.ts` sobre `mergeSearchResults` con `P ⊄ G`
- [ ] 4.14 «Saturación de la lectura prioritaria»: `global-search-route.test.ts`, P devuelve 21 filas sin la referencia igual → lectura adicional de la referencia exacta, que queda primera, 20 resultados y `has_more: true`
- [ ] 4.15 «Exacta con muchas coincidencias»: `global-search-route.test.ts`, con más de 20 coincidencias de título la referencia exacta (lectura P) encabeza los 20 resultados
- [ ] 4.16 «Sin duplicados»: `global-search.test.ts`, un pedido presente en P y en G aparece una vez y cuenta una vez para `has_more`

ORD-11
- [ ] 4.17 «Referencia de otro tenant»: `phase79_orders_global_search.sql`, dos tenants y usuarios sintéticos (`pg_temp.as_user`), el usuario de A no obtiene el pedido de B
- [ ] 4.18 «Tenant en la petición»: `global-search-route.test.ts`, un parámetro `tenant_id`/`tenant` ajeno no altera el `eq("tenant_id")`, que siempre es el de la sesión
- [ ] 4.19 «Teléfono de un cliente ajeno»: `phase79_orders_global_search.sql`, el teléfono de un cliente de B no devuelve clientes ni pedidos al usuario de A; también con membresía inactiva
- [ ] 4.20 «Miembro de dos tenants»: `phase79_orders_global_search.sql` y `global-search-route.test.ts`, con membresía activa en A y B y sesión en A, ni la referencia ni el teléfono de B devuelven resultados porque toda lectura (P, G y la adicional) lleva `eq("tenant_id", A)`
- [ ] 4.21 «Sin sesión o sin membresía»: `global-search-route.test.ts`, 401/403/503 de `requireCurrentAccess` antes de cualquier lectura; prueba estática de que la ruta no importa `lib/supabase/admin` ni usa la clave de servicio
- [ ] 4.22 «Datos de contacto»: `global-search-route.test.ts`, el select cerrado y la respuesta no contienen `phone` ni `email`

ORD-12
- [ ] 4.23 «Consulta corta»: `global-search-route.test.ts`, `q` de 1 carácter → 400 `query_too_short` sin llamadas al cliente Supabase
- [ ] 4.24 «Cero coincidencias»: `global-search-route.test.ts` y `global-search.test.ts`, P y G vacías → `results: []` y `has_more: false`
- [ ] 4.25 «Justo veinte coincidencias»: `global-search-route.test.ts` y `global-search.test.ts`, 20 pedidos distintos → 20 resultados y `has_more: false`
- [ ] 4.26 «Justo veintiuna coincidencias»: `global-search-route.test.ts` y `global-search.test.ts`, 21 pedidos distintos → 20 resultados y `has_more: true`
- [ ] 4.27 «Muchas coincidencias»: `global-search-route.test.ts`, 30 filas simuladas → 20 resultados y `has_more: true`
- [ ] 4.28 «Unión de lecturas»: `global-search.test.ts`, P devuelve 15 filas y G 10 filas distintas, ninguna saturada → 20 resultados con las 15 de P primero y `has_more: true`
- [ ] 4.29 «Consulta larga»: `global-search.test.ts`, una consulta de más de 80 caracteres se recorta a 80
- [ ] 4.30 «Escritura rápida»: `lib/orders/global-search-ui.test.ts` sobre el controlador puro del diálogo (el proyecto no usa jsdom) con temporizador simulado de `node:test`: solo se envía la última consulta y una respuesta tardía no sustituye a la actual

ORD-13
- [ ] 4.31 «Atajo desde otra pantalla»: `global-search-ui.test.ts` sobre el predicado del atajo (Ctrl+K y Cmd+K abren; con Alt/Shift o en composición IME no) y E2E Staging (Playwright del harness) desde `/clients`: la URL no cambia
- [ ] 4.32 «Selección de un resultado»: E2E Staging, elegir un resultado abre `/orders/{id}` y el diálogo se cierra
- [ ] 4.33 «Cerrar sin elegir»: E2E Staging, Escape cierra el diálogo y `document.activeElement` vuelve a ser el botón «Buscar»
- [ ] 4.34 «Sin permiso»: `global-search-ui.test.ts`, el predicado del atajo y la visibilidad del botón dependen de `canReadOperationalOverview(role)`

ORD-14
- [ ] 4.35 «Carga»: `global-search-ui.test.ts`, el estado de carga es distinto del estado vacío
- [ ] 4.36 «Error del servidor»: `global-search-ui.test.ts`, una respuesta 500 lleva al estado de error con reintento y conserva la consulta
- [ ] 4.37 «Sin resultados»: `global-search-ui.test.ts` y marcado con `renderToStaticMarkup`, el estado vacío muestra el mensaje y la región `aria-live` anuncia 0 resultados
- [ ] 4.38 «Teclado»: `global-search-ui.test.ts` (flechas mueven el resaltado con tope en los extremos, Enter devuelve el `id` resaltado) y E2E Staging con teclado solo
- [ ] 4.39 «Pantalla de móvil»: E2E Staging con viewport de 360 px, sin desplazamiento horizontal y resultados seleccionables

Permisos y privacidad
- [ ] 4.41 Permisos por rol: `global-search-route.test.ts`, los cinco roles de membresía reciben resultados y el resto de casos (sin sesión, sin membresía) no; `global-search-ui.test.ts` comprueba botón y atajo solo con `canReadOperationalOverview`
- [ ] 4.42 Privacidad de logs: `global-search-route.test.ts`, la ruta no escribe el texto buscado en `console` ni en el cuerpo de los errores

Integración en CI
- [ ] 4.40 Añadir `phase79_orders_global_search` al job Database de `.github/workflows/release-gate.yml`. Verificación: `ci/release-gate/db-suite-coverage.test.ts` en verde

## 5. E2E Staging

- [ ] 5.1 Escenario E2E en `e2e/staging/` con el tenant de pruebas sintético (nunca DEMO como tenant de trabajo): búsqueda por referencia, número, teléfono y email, archivado visible, y control negativo obligatorio con un pedido sintético de otro tenant de Staging fijado en `foreign-fixtures.ts`. Verificación: ejecución registrada en la matriz

## 6. Verificación y cierre

- [ ] 6.1 `npx tsx --test`, `npm run lint`, `npm run build` y `npm run spec:validate` en verde en la PR de implementación
- [ ] 6.2 Medir el p95 de `GET /api/orders/search` con el método de design.md («Método de medición del p95»); si supera 500 ms en algún tipo de consulta, registrar la necesidad de índices en `docs/sdd-baseline/open-questions.md` (change aparte con migración, M-C)
- [ ] 6.3 Revisión manual de accesibilidad: teclado completo, lector de pantalla (recuento anunciado) y 360 px
- [ ] 6.4 Registrar en `docs/sdd-baseline/open-questions.md` la pregunta sobre el acceso de `staff` a archivados con el número libre en ese momento (OQ-39 provisional) y, como última tarea, actualizar `docs/sdd-baseline/evidence/orders-core.md` con ORD-09…ORD-14 (aprobación, implementación, verificación y columna de disponibilidad por entorno)

## Workflow follow-up

- Archivar el change en la misma PR que el código, con `tasks.md` completo y la matriz actualizada; revisar el `Purpose` de `orders-core` para incluir la consulta.
- Disponibilidad en Production solo tras el despliegue normal, registrada en la matriz.
