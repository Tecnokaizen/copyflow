## Why

Para encontrar un pedido hoy hay que ir a «Todos los pedidos», cambiar a la vista Lista y usar su campo `q`, que solo busca en referencia, título y nombre del cliente, excluye los archivados y no admite teléfono ni email. En mostrador el dato que trae el cliente suele ser su teléfono o el número del resguardo, y la búsqueda obliga a abandonar la pantalla en la que se está trabajando.

## What Changes

- Botón permanente «Buscar» en la cabecera compartida (`AppNav`) de todas las pantallas internas, visible para los roles que pueden leer pedidos (hoy los cinco roles de membresía).
- Diálogo de búsqueda sobre la pantalla actual, con atajo Ctrl+K / Cmd+K (no hay conflicto con atajos actuales: verificado en el código y en TipTap).
- Ruta de solo lectura `GET /api/orders/search?q=` que busca por referencia, título, cliente (nombre, empresa, contacto), teléfono (sin separadores; `+34` o `0034` solo con un número español completo; el resto, tal como se escribe) y email, en pedidos activos y archivados y con clientes activos o dados de baja.
- Máximo 20 resultados, sin truncar clientes candidatos: dos lecturas de pedidos (prioridad por referencia/número y búsqueda general) y un `has_more` exacto: verdadero si y solo si hay más de 20 pedidos distintos entre las dos lecturas, aunque una coincidencia prioritaria no aparezca en la búsqueda general.
- Reutiliza el normalizador y el escape de `lib/orders/list-search.ts` y la sesión de usuario con RLS; sin `service_role`, sin migración, sin cambios de RLS ni de contratos existentes. `GET /api/orders` y su parámetro `q` no cambian.
- Al elegir un resultado se abre la ficha existente `/orders/{id}`.
- Pruebas: unitarias (normalización, orden, fusión y `has_more`), de ruta (guardas, tenant de sesión, límites), suite SQL de aislamiento entre tenants (incluido un usuario miembro de dos tenants) y E2E en Staging con un control negativo sobre otro tenant.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `orders-core`: se añaden ORD-09 a ORD-14 (consulta global de pedidos). La capacidad ya es dueña de las «vistas» de pedidos según `docs/sdd-baseline/capabilities.md`.

## Impact

- Prioridad **P1** · nivel **N1** (arquitecto) · clase de merge **M-B**. **Autorizado por Ruben el 02/12/2026** como bloque de implementación M-B, sujeto a revisión arquitectónica y CI. La normalización de `+34`/`0034` para números españoles completos (sustituye al recorte de 1 a 3 dígitos), el `has_more` sobre la unión deduplicada y el acceso de `staff` a archivados están aprobados por el arquitecto. Sin migraciones, RPC ni cambios de infraestructura: cualquier necesidad de ese tipo se escala al arquitecto.
  - Justificación de M-B: AGENTS.md reserva a M-C (autorización expresa de Ruben) billing, Stripe Live, derechos efectivos, autenticación, tenancy, RLS, secretos, infraestructura y migraciones de Production. Este change no modifica ninguno: no hay migración, ni política RLS nueva o cambiada, ni cambio de autenticación o de tenancy; es runtime de solo lectura que consume las políticas existentes con la sesión del usuario. AGENTS.md no exige M-C para un runtime nuevo de lectura. Como toca lectura multi-tenant, la implementación va dentro del bloque autorizado y las pruebas de aislamiento (ORD-11) y de permisos por rol son condición de merge.
  - Si el arquitecto o Ruben lo reclasifican como M-C, la implementación espera su autorización expresa; el contenido del change no varía.
- Requisitos: ORD-09, ORD-10, ORD-11, ORD-12, ORD-13, ORD-14 (`ADDED`). ORD-07 queda reservado por `add-order-unarchive-and-balance-guard` y ORD-08 por la PR #209 (idempotencia del alta de pedidos).
- Código previsto: `components/app-nav.tsx`, nuevos `components/orders/global-search/*`, `lib/orders/global-search.ts`, `lib/orders/global-search-ui.ts`, `app/api/orders/search/route.ts`; pruebas en `lib/orders/`, `supabase/tests/`, `e2e/staging/` y `ci/release-gate/`.
- Ficheros añadidos en la implementación además de los previstos (declarados al arquitecto): `lib/orders/global-search-query.ts` (las lecturas, compartidas por la ruta y por el harness), `lib/orders/global-search.postgrest-harness.test.ts` y `.github/workflows/orders-search-postgrest.yml` (puerta PostgREST de la tarea 1.1; es una adición de CI, no de infraestructura de producto), `lib/orders/global-search-route.test.ts`, `e2e/staging/orders-search.ts` y `orders-search.test.ts`, `flowSearch` en `e2e/staging/run.ts` y el campo Teléfono en el alta de cliente del E2E, y `phase79_orders_global_search.sql` en el job Database de `release-gate.yml`.
- Sin dependencias nuevas: el diálogo usa el elemento nativo `<dialog>` con `showModal()`, como `components/quotes/quote-dialog.tsx` (el proyecto no instala Radix Dialog).
- Solapes (campo «Solapes» de la PR):
  - Con las PR #209 (ORD-08), #206 (OQ-38) y #204: comparten la capacidad `orders-core` y `docs/sdd-baseline/`, con IDs disjuntos. Este change no edita `docs/sdd-baseline/open-questions.md`: la pregunta abierta propuesta se numera de forma provisional como OQ-39 y se registra al implementar, tras fusionar #204 y #206.
  - Número de suite SQL `phase79` provisional: las suites `phase72` a `phase78` están reservadas por PR abiertas (#204, #206, #207, #208, #209, #210, #211); se confirma el primer número libre contra `main` al implementar.
  - Ninguna PR abierta toca `components/app-nav.tsx` ni `lib/orders/list-search.ts`; #159 y #160 (borrador, no fusionables) tocan `app/api/orders/route.ts`, que este change no modifica.
  - `docs/sdd-baseline/evidence/orders-core.md` se actualiza al implementar, no en esta PR documental.
- Rollback: revertir la PR; no hay datos ni esquema que deshacer.

## Criterios de aceptación

1. Desde cualquier pantalla interna con cabecera, el botón y Ctrl+K / Cmd+K abren el diálogo y la URL no cambia.
2. Buscar `SUR4-0217`, `0217`, `217` o `000217` en el tenant SUR4 devuelve ese pedido en primera posición, aunque haya más de 20 coincidencias por título.
3. Un teléfono escrito con o sin espacios, guiones, puntos, paréntesis o prefijo `+34`/`0034` encuentra los pedidos de ese cliente, y `+34 600 12 34 56` no devuelve `700 12 34 56`; las búsquedas parciales y de otros países coinciden tal como se escriben; un email parcial también; un cliente dado de baja también.
4. Un pedido archivado aparece y se identifica como archivado.
5. Cada resultado muestra número, título, cliente, estado, tienda y fecha de entrega, y no expone teléfono ni email; elegirlo abre su ficha.
6. Con una referencia o un teléfono que solo existen en otro tenant no hay resultados, tampoco para un usuario miembro de ambos tenants (E2E y suite SQL).
7. Sin sesión: 401; sin membresía activa: 403; consulta de 1 carácter: 400; nunca más de 20 resultados; `has_more` falso con 0 o 20 coincidencias y verdadero con 21.
8. Carga, error con reintento y «sin resultados» se distinguen; todo se opera con teclado y el diálogo cabe en un móvil de 360 px.
