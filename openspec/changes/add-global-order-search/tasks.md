Sin tareas de migración: el change no tiene migración. Cada commit referencia el ID de requisito. Este change es documental hasta que Ruben autorice un bloque de implementación; las tareas 1 a 6 no se ejecutan antes.

## 1. Puerta de verificación y lógica pura (ORD-09, ORD-10, ORD-12)

- [ ] 1.1 Puerta previa: ampliar `lib/orders/list-search.postgrest-harness.test.ts` (o un fichero hermano) con el embed `client_search:clients()` filtrado por `client_search.or=(name, company_name, contact_name, email, phone)` y el `or` de primer nivel con `client_search.not.is.null`, incluidos teléfono con separadores, caracteres especiales y pedidos archivados, contra Supabase local. Verificación: el harness pasa; si falla, detener la implementación y escalar (RPC con migración → M-C)
- [ ] 1.2 Reconfirmar contra `main` los números provisionales (ORD-09..14, OQ-39, `phase79`) y el estado de las PR #204, #206, #209, #159 y #160. Verificación: nota en la PR de implementación
- [ ] 1.3 Crear `lib/orders/global-search.ts` (servidor) y `lib/orders/global-search-ui.ts` (controlador puro del diálogo: estados, espera, descarte de respuestas, atajo y navegación por teclado). `global-search.ts` reutiliza `normalizeOrdersListQuery`, `escapeRegexLiteral` y `quotePostgrestFilterValue` de `lib/orders/list-search.ts` y aporta validación 2–80, patrones de la lectura P y de teléfono (dígitos unidos por `[^0-9]*`, solo con 4+ dígitos), fusión P+G sin duplicados con corte a 20 y cálculo de `has_more`. Verificación: `npx tsx --test lib/orders/global-search.test.ts lib/orders/global-search-ui.test.ts` en verde
- [ ] 1.4 Confirmar que `lib/orders/list-search.ts` y `GET /api/orders` no cambian de comportamiento. Verificación: `lib/orders/list-search.test.ts` y `list-search.postgrest-harness.test.ts` en verde sin modificar los existentes

## 2. Ruta API (ORD-09, ORD-11, ORD-12)

- [ ] 2.1 Crear `app/api/orders/search/route.ts` (GET): `requireCurrentAccess`, `canReadOperationalOverview`, tenant de `access.context`, `createClient()` de `lib/supabase/server.ts`, las lecturas P y G de design.md §3 con `.eq("tenant_id", …)`, respuesta `{ results, has_more }` con `operationalJson`. Verificación: `npm run build` y pruebas del grupo 4
- [ ] 2.2 Comprobar que la ruta pasa `ci/release-gate/api-route-guards.test.ts` sin excepción nueva. Verificación: `npx tsx --test ci/release-gate/api-route-guards.test.ts`

## 3. Interfaz (ORD-13, ORD-14)

- [ ] 3.1 Crear `components/orders/global-search/global-order-search-dialog.tsx` (`<dialog>` + `showModal()`, combobox/listbox, espera de 250 ms, `AbortController`, estados de carga, error con reintento y vacío, región `aria-live`, pantalla completa por debajo de `sm`). Verificación: pruebas del grupo 4 y revisión manual en 360 px
- [ ] 3.2 Añadir en `components/app-nav.tsx` el botón «Buscar» (solo con `ready` y `canReadOperationalOverview`) y el listener Ctrl+K / Cmd+K en `AppNavContent`. Verificación: pruebas del grupo 4 y `npm run lint`

## 4. Pruebas (una por escenario)

- [ ] 4.1 ORD-09 «Teléfono con separadores»: `lib/orders/global-search.test.ts` (patrón) y `supabase/tests/phase79_orders_global_search.sql` (`600 12 34 56` ↔ `600-123-456` con el operador `~*` que genera `imatch`)
- [ ] 4.2 ORD-09 «Pedido archivado»: `lib/orders/global-search-route.test.ts`, la lectura G no aplica filtro de archivado y el resultado lleva `archived: true`
- [ ] 4.3 ORD-09 «Email parcial»: `phase79_orders_global_search.sql`, un fragmento de email devuelve los pedidos del cliente
- [ ] 4.4 ORD-09 «Cliente dado de baja»: `phase79_orders_global_search.sql`, un pedido de un cliente inactivo se encuentra por el nombre del cliente
- [ ] 4.5 ORD-09 «Caracteres especiales»: `global-search.test.ts` (escape de `% * ( ) , \`) y harness PostgREST de la tarea 1.1, sin error y sin coincidencias ajenas
- [ ] 4.6 ORD-10 «Referencia exacta»: `global-search.test.ts`, `sur4-0217` ordena `SUR4-0217` primero frente a coincidencias de título
- [ ] 4.7 ORD-10 «Solo el número»: `global-search.test.ts`, `217` y `0217` ponen `SUR4-0217` delante de coincidencias por título o cliente y no seleccionan `SUR4-10217`
- [ ] 4.8 ORD-10 «Exacta con muchas coincidencias»: `global-search-route.test.ts`, con más de 20 coincidencias de título la referencia exacta (lectura P) encabeza los 20 resultados
- [ ] 4.9 ORD-10 «Sin duplicados»: `global-search.test.ts`, un pedido presente en P y en G aparece una vez
- [ ] 4.10 ORD-11 «Referencia de otro tenant»: `phase79_orders_global_search.sql`, dos tenants y usuarios sintéticos (`pg_temp.as_user`), el usuario de A no obtiene el pedido de B
- [ ] 4.11 ORD-11 «Tenant en la petición»: `global-search-route.test.ts`, un parámetro `tenant_id`/`tenant` ajeno no altera el `eq("tenant_id")`, que siempre es el de la sesión
- [ ] 4.12 ORD-11 «Teléfono de un cliente ajeno»: `phase79_orders_global_search.sql`, el teléfono de un cliente de B no devuelve clientes ni pedidos al usuario de A; también con membresía inactiva
- [ ] 4.13 ORD-11 «Miembro de dos tenants»: `phase79_orders_global_search.sql` y `global-search-route.test.ts`, con membresía activa en A y B y sesión en A, ni la referencia ni el teléfono de B devuelven resultados porque toda lectura lleva `eq("tenant_id", A)`
- [ ] 4.14 ORD-11 «Sin sesión o sin membresía»: `global-search-route.test.ts`, 401/403/503 de `requireCurrentAccess` antes de cualquier lectura; prueba estática de que la ruta no importa `lib/supabase/admin` ni usa la clave de servicio
- [ ] 4.15 ORD-11 «Datos de contacto»: `global-search-route.test.ts`, el select cerrado y la respuesta no contienen `phone` ni `email`
- [ ] 4.16 ORD-12 «Consulta corta»: `global-search-route.test.ts`, `q` de 1 carácter → 400 `query_too_short` sin llamadas al cliente Supabase
- [ ] 4.17 ORD-12 «Muchas coincidencias»: `global-search-route.test.ts`, 30 filas simuladas → 20 resultados y `has_more: true`
- [ ] 4.18 ORD-12 «Justo veinte coincidencias»: `global-search-route.test.ts`, 20 filas simuladas → 20 resultados y `has_more: false`
- [ ] 4.19 ORD-12 «Consulta larga»: `global-search.test.ts`, una consulta de más de 80 caracteres se recorta a 80
- [ ] 4.20 ORD-12 «Escritura rápida»: `lib/orders/global-search-ui.test.ts` sobre el controlador puro del diálogo (el proyecto no usa jsdom) con temporizador simulado de `node:test`: solo se envía la última consulta y una respuesta tardía no sustituye a la actual
- [ ] 4.21 ORD-13 «Atajo desde otra pantalla»: `global-search-ui.test.ts` sobre el predicado del atajo (Ctrl+K y Cmd+K abren; con Alt/Shift o en composición IME no) y E2E Staging (Playwright del harness) desde `/clients`: la URL no cambia
- [ ] 4.22 ORD-13 «Selección de un resultado»: E2E Staging, elegir un resultado abre `/orders/{id}` y el diálogo se cierra
- [ ] 4.23 ORD-13 «Cerrar sin elegir»: E2E Staging, Escape cierra el diálogo y `document.activeElement` vuelve a ser el botón «Buscar»
- [ ] 4.24 ORD-13 «Sin permiso»: `global-search-ui.test.ts`, el predicado del atajo y la visibilidad del botón dependen de `canReadOperationalOverview(role)`
- [ ] 4.25 ORD-14 «Carga»: `global-search-ui.test.ts`, el estado de carga es distinto del estado vacío
- [ ] 4.26 ORD-14 «Error del servidor»: `global-search-ui.test.ts`, una respuesta 500 lleva al estado de error con reintento y conserva la consulta
- [ ] 4.27 ORD-14 «Sin resultados»: `global-search-ui.test.ts` y marcado con `renderToStaticMarkup`, el estado vacío muestra el mensaje y la región `aria-live` anuncia 0 resultados
- [ ] 4.28 ORD-14 «Teclado»: `global-search-ui.test.ts` (flechas mueven el resaltado con tope en los extremos, Enter devuelve el `id` resaltado) y E2E Staging con teclado solo
- [ ] 4.29 ORD-14 «Pantalla de móvil»: E2E Staging con viewport de 360 px, sin desplazamiento horizontal y resultados seleccionables
- [ ] 4.30 Añadir `phase79_orders_global_search` al job Database de `.github/workflows/release-gate.yml`. Verificación: `ci/release-gate/db-suite-coverage.test.ts` en verde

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
