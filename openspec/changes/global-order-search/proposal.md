## Why

Encontrar un pedido hoy exige volver al listado: `GET /api/orders?q=` solo busca referencia, título y nombre de cliente, excluye los archivados y no encuentra por teléfono ni por email, que es como identifica el mostrador a un cliente que llama o se presenta. No hay un acceso de búsqueda en las pantallas internas. Un buscador global permanente evita perder tiempo y duplicar pedidos por no localizar el existente.

## What Changes

- Botón permanente de búsqueda en la navegación compartida (`AppNav`) y atajo Ctrl/Cmd+K, que abren un diálogo sin abandonar la pantalla actual.
- Búsqueda por referencia, título, nombre, teléfono y email del cliente, sobre pedidos activos y archivados accesibles, con prioridad a la coincidencia exacta de referencia.
- Resultado con referencia, título, cliente, estado, tienda y fecha de entrega; al elegirlo se abre la ficha existente.
- Ruta nueva de solo lectura `GET /api/orders/search` que reutiliza los helpers de `lib/orders/list-search.ts`, con la sesión del miembro y RLS; límite de 20 resultados.
- Estados de carga, error y sin resultados; accesible por teclado y responsive.
- Sin migración, sin cambios de RLS, sin `service_role`.
- Fuera de alcance: búsqueda de presupuestos o clientes, índices (change aparte si se supera el umbral de rendimiento), restringir los archivados a `staff`.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `orders-core`: se añaden `ORD-09` a `ORD-14`.

## Impact

- Prioridad P1 · nivel **N1** (arquitecto) · clase de merge **M-B** propuesta (lectura multi-tenant sin cambios de RLS; el arquitecto confirma si basta un bloque autorizado). Esta PR es solo diseño (M-A); la implementación exige autorización de dirección de producto.
- Requisitos afectados: ORD-09…ORD-14 (nuevos, `ADDED`). La numeración evita ORD-07 (desarchivado) y ORD-08 (idempotencia).
- Criterios de aceptación verificables: (1) el control está en todas las pantallas internas con sesión; (2) una búsqueda por cada criterio devuelve el pedido esperado; (3) la referencia exacta va primera; (4) un miembro de A nunca recibe pedidos de B; (5) cada petición devuelve como máximo 20 filas; (6) Esc cierra y devuelve el foco; (7) p95 ≤ 500 ms con 5 000 pedidos sintéticos en Staging.
- Rollback: revertir la PR; no hay datos ni esquema que deshacer.
- Solapes: `components/app-nav.tsx` y `lib/orders/` nuevos; `release-gate.yml` (lista de suites) con #207, #208, #209 y #210; sin solape con `app/api/orders/route.ts`.
