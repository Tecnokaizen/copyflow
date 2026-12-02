## 1. Servicio de búsqueda

- [ ] 1.1 `lib/orders/global-search.ts`: normalización (2–80), patrón de teléfono con separadores, consulta de clientes (≤ 50 ids) y de pedidos (≤ 20), orden con referencia exacta primero
- [ ] 1.2 `app/api/orders/search/route.ts`: `requireCurrentAccess`, sesión del miembro, DTO mínimo (ORD-11), 400 fuera de 2–80, sin `createAdminClient`
- [ ] 1.3 Añadir la ruta a las listas de guards de `ci/release-gate/api-route-guards.test.ts` si procede

## 2. Interfaz

- [ ] 2.1 `components/orders/global-search/global-order-search-dialog.tsx` y `lib/orders/global-search-ui.ts` (debounce 250 ms, `AbortController`, estados carga/error/vacío)
- [ ] 2.2 Botón permanente y atajo Ctrl/Cmd+K en `components/app-nav.tsx`, sin disparar si el foco ya usa Mod-K
- [ ] 2.3 Accesibilidad: combobox/listbox, `aria-live`, focus trap, Esc con retorno de foco, versión estrecha

## 3. Pruebas (una por escenario)

- [ ] 3.1 Prueba de componente: abre desde el control y con Ctrl+K y Cmd+K; no se pinta sin sesión (ORD-09)
- [ ] 3.2 Pruebas de servicio: teléfono con separadores, email, nombre, título, referencia exacta primera, archivado marcado, rechazo < 2 y > 80 (ORD-10)
- [ ] 3.3 Pruebas de la ruta: DTO con los seis campos, límite 20, aviso de refinar, selección abre la ficha (ORD-11)
- [ ] 3.4 `supabase/tests/phase79_orders_global_search.sql`: con RLS, un miembro de A no ve pedidos de B por referencia ni por cliente; sin membresía no ve nada (ORD-12)
- [ ] 3.5 Prueba de código fuente: la ruta y el servicio no importan `createAdminClient` ni `service_role`; la ruta responde 401 sin sesión (ORD-12)
- [ ] 3.6 Pruebas de la interfaz: vacío, error con reintento sin resultados obsoletos, teclado (flechas, Enter, Esc con foco) (ORD-13)
- [ ] 3.7 Pruebas de debounce y cancelación; contador de consultas por búsqueda ≤ 2 (ORD-14)
- [ ] 3.8 E2E Staging con `foreign-fixtures.ts`: aislamiento entre dos tenants y los cinco roles
- [ ] 3.9 Medir p95 con 5 000 pedidos sintéticos en Staging y registrar el resultado; si > 500 ms, abrir change de índices
- [ ] 3.10 Añadir la suite al job Database de `release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`

## 4. Cierre

- [ ] 4.1 Actualizar `docs/sdd-baseline/evidence/orders-core.md` (ORD-09…14, disponibilidad por entorno) y registrar la pregunta OQ-39
- [ ] 4.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
