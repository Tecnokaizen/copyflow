## Why

El alta de pedidos (`POST /api/orders`) no es idempotente (OQ-21, auditoría 13/10 FN-3): si la respuesta se pierde por un fallo de red o un doble clic, el reintento crea un segundo pedido con otra referencia. En un mostrador con conexión inestable el duplicado llega a producción y al cliente final; hoy solo se detecta a mano.

## What Changes

- Nuevo requisito `ORD-08`: el alta acepta una clave de idempotencia opcional y, repetida por el mismo miembro y tenant, devuelve el pedido ya creado sin crear otro ni consumir referencia.
- Columna nueva `orders.idempotency_key` (uuid, nula) con índice único parcial `(tenant_id, idempotency_key)` y huella `idempotency_hash` del contenido para detectar la reutilización de la clave con otro contenido (422).
- `authenticated` recibe `INSERT` solo sobre esas dos columnas nuevas (el alta sigue siendo escritura directa limitada, `ORD-06`); no se concede ningún `UPDATE`.
- La ruta responde 201 en el alta y 200 con `replay: true` en el reintento; sin clave el comportamiento actual no cambia (expand: compatibilidad con la aplicación desplegada).
- El formulario de alta genera una clave por intento y la reutiliza en los reintentos hasta que el alta tiene éxito.
- Suite SQL nueva `supabase/tests/phase76_order_create_idempotency.sql`, añadida al job Database de `release-gate.yml`.
- Fuera de alcance: rutas que crean pedidos por otros medios (Kiosk, voz/IA), hacer obligatoria la clave y cualquier cambio de referencias.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `orders-core`: se añade `ORD-08`.

## Impact

- Prioridad P1 · nivel **N1** (arquitecto) · clase de merge **M-C**: lleva migración de Production y toca el `GRANT` de `orders`. Este change es solo diseño (M-A); la implementación, el merge y la aplicación en Production exigen autorización expresa de Ruben, independientes entre sí y de la aprobación del change.
- Requisitos afectados: ORD-08 (nuevo, `ADDED`). `ORD-01` y `ORD-06` no cambian de texto.
- Migración (sello al abrir la PR de implementación): `ADD COLUMN` nulas sin valor por defecto (sin reescritura de tabla), índice único parcial y `GRANT INSERT` de dos columnas. Rollback: `DROP INDEX`, `REVOKE` y `DROP COLUMN`; los pedidos existentes no cambian.
- Riesgo: `orders` es la tabla más escrita; el índice es parcial (`where idempotency_key is not null`), por lo que no afecta a las altas sin clave. El guard de grants por defecto y `release_gate_security_invariants` deben seguir en verde.
- Solapes: comparte `app/api/orders/route.ts` y la lista de suites de `release-gate.yml` con `add-order-unarchive-and-balance-guard` (PR #208); el orden de merge lo fija el arquitecto.
