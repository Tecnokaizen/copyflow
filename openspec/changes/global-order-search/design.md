## Contexto

No hay layout autenticado compartido: cada pantalla interna pinta `AppNav` (`components/app-nav.tsx`), que es la cabecera común de hecho. La búsqueda actual (`GET /api/orders?q=`, `lib/orders/list-search.ts`) solo cubre referencia, título y nombre de cliente, excluye archivados salvo `filter=archived` y no cubre teléfono ni email. Los cinco roles leen pedidos (`canReadOperationalOverview`; RLS `orders_select_member`, `clients_select_member`). Ctrl/Cmd+K está libre: ningún atajo global lo usa. El patrón de diálogo existente es `<dialog>` (`components/quotes/quote-dialog.tsx`).

## Decisiones

1. **Ruta nueva de lectura, no ampliar la del listado.** `GET /api/orders/search?q=` devuelve un DTO mínimo (ORD-11) y deja intacta la del listado (consumida por varias pantallas). Reutiliza `normalizeOrdersListQuery`, `escapeRegexLiteral` y `quotePostgrestFilterValue` para no duplicar el escape de patrones. Capa: aplicación + RLS.
2. **Sesión del miembro, nunca `service_role`.** `createClient()` de sesión; el tenant sale de `requireCurrentAccess` y de ningún parámetro. Todas las lecturas pasan por RLS; el filtro `tenant_id` explícito es defensa en profundidad, no la única barrera. Capa: BD (RLS) + aplicación. Lo comprueba una prueba de código fuente (sin `createAdminClient`) y la suite de aislamiento.
3. **Como mucho dos consultas (ORD-14).** (a) Clientes del tenant cuya `name`, `email` o `phone` coincide (el teléfono se compara solo con dígitos: se escribe el patrón con separadores opcionales entre dígitos, sin columna normalizada nueva); límite 50 ids. (b) Pedidos del tenant con `reference` o `title` coincidente **o** `client_id` en (a), con `limit(20)` y orden: referencia exacta primero, luego `created_at` descendente. Los archivados se incluyen (ORD-10) y se marcan con `archived_at`. Sin campos redundantes ni migración.
4. **Prioridad de la referencia exacta.** Si el texto coincide con una referencia completa, ese pedido se consulta por igualdad y se antepone; el resto va por coincidencia parcial. Así la coincidencia exacta no depende del límite.
5. **Staff y archivados.** Hoy la navegación oculta «Archivados» a `staff` pero la API no lo restringe; el buscador devuelve archivados a todos los roles, igual que hoy la API. Restringirlo es un change de la vista y de la API (pregunta N1, propuesta OQ-39). Esta decisión no amplía el acceso de datos existente.
6. **Interfaz.** Componente `GlobalOrderSearchDialog` con `<dialog>` modal, `role="combobox"` + `listbox`, resultados con `aria-live="polite"`, focus trap nativo, Esc cierra y devuelve el foco al botón. Atajo registrado en un único `useEffect` global que ignora el evento si el foco está en un `input`/`textarea`/editor que ya usa Mod-K (TipTap Link 3.x no registra `Mod-k`, comprobado). Debounce de 250 ms y `AbortController` (ORD-14).
7. **Control en `AppNav`.** El botón se pinta con la navegación a quienes tienen acceso a pedidos; en pantallas estrechas se reduce a icono con nombre accesible.

## Seguridad, rendimiento y compatibilidad

- **Seguridad:** solo lectura; sin parámetros de tenant; respuesta 401 sin sesión y 400 con texto fuera de 2–80 caracteres; no se registra el texto buscado en logs (puede ser un teléfono).
- **Rendimiento:** `imatch` sobre `orders.title` no usa índice. Umbral fijado: si el p95 supera 500 ms con 5 000 pedidos sintéticos en Staging, se abre un change aparte con índice (migración, M-C). Con los 615 pedidos de Production (02/12/2026) no se espera.
- **Compatibilidad:** no cambia la ruta del listado ni ninguna otra; el botón es aditivo en `AppNav`.

## Orden de implantación

Una sola PR de aplicación (sin migración). Staging: E2E con fixtures de dos tenants. Production: tras el despliegue normal, comprobación manual con un pedido conocido.

## Rollback

Revertir la PR. No hay migración, datos ni configuración que deshacer.

## Riesgos y preguntas abiertas

- **N1:** clasificación M-B del buscador (lectura multi-tenant sin cambios de RLS); confirmar que basta un bloque autorizado y no es M-C de tenancy.
- **N1:** `staff` y archivados (propuesta OQ-39).
- Rendimiento por `imatch` (decisión 3 y umbral).
