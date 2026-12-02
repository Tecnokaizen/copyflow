## Contexto

`POST /api/orders` valida el cuerpo, comprueba las relaciones del tenant, resuelve el único estado inicial e inserta directamente en `orders` con las columnas concedidas a `authenticated` (migración `20261022120000`). La referencia la asigna `tg_assign_order_reference` (contador por tenant) en el mismo `INSERT`. No hay clave de deduplicación: dos peticiones iguales producen dos pedidos.

## Decisiones

1. **Columna con índice único parcial, no tabla de peticiones ni RPC.** La unicidad la decide la base de datos de forma atómica: dos peticiones simultáneas con la misma clave chocan en el índice y solo una inserta. Capa que lo garantiza: BD. Se descarta una tabla `order_creation_requests` (más piezas, caducidad y limpieza) y una RPC de alta (rompe `ORD-06`, que limita la escritura directa al `INSERT`).
2. **La clave es opcional.** Sin clave la ruta se comporta como hoy; así la aplicación desplegada y la nueva conviven. Hacerla obligatoria sería un change posterior (contract), tras medir su uso.
3. **Ámbito de la clave: tenant + miembro.** El índice es `(tenant_id, idempotency_key)`; en el reintento la ruta solo devuelve el pedido si `created_by` es quien llama. Una clave ya usada por otro miembro del tenant responde 409: no se filtra un pedido ajeno.
4. **Huella del contenido.** `idempotency_hash` guarda el sha256 del cuerpo normalizado (título, prioridad, vencimiento, relaciones, notas). Misma clave y huella distinta → 422 `idempotency_key_reuse` y no se crea nada: la clave identifica un intento, no un pedido cualquiera.
5. **Respuesta del reintento: 200 con `replay: true` y el mismo pedido.** El alta nueva sigue siendo 201. El cliente trata ambas como éxito.
6. **Sin huecos de referencia.** El `INSERT` fallido por el índice revierte con su transacción, incluido el incremento del contador de `tg_assign_order_reference`; el reintento no consume referencia. La suite lo comprueba con la referencia siguiente.
7. **Actividad una sola vez.** `order.created` se registra por trigger en el `INSERT`; el que choca no deja rastro. La suite comprueba una única entrada.
8. **Cliente.** El formulario genera `crypto.randomUUID()` al abrirse, lo envía en la cabecera `Idempotency-Key` y lo conserva mientras el alta no tenga éxito (error de red, 5xx); tras el éxito o al abrir un formulario nuevo se genera otra. Una clave con formato no UUID se rechaza con 400.
9. **Concesión mínima.** `GRANT INSERT (idempotency_key, idempotency_hash)` a `authenticated`; sin `UPDATE`, así que un cliente no puede reasignar la clave de un pedido existente. El comentario de la ruta ya exige ampliar el `GRANT` antes de añadir columnas al `INSERT`.

## Plan de pruebas de concurrencia, replay e integridad transaccional

Decisión N1 (02/12/2026): 409 entre miembros distintos; Kiosk y voz/IA fuera del alcance inicial. Las pruebas se diseñan para que cada garantía tenga su capa:

**Replay (BD, suite `phase76`, una sesión).** Misma clave y tenant: el segundo `INSERT` falla con `23505` sobre `orders_tenant_idempotency_key_uidx` y queda un solo pedido; clave en otro tenant no choca; sin clave no se deduplica (dos altas sin clave dan dos pedidos); el `GRANT` a `authenticated` cubre las dos columnas pero no `UPDATE`, y `anon` no inserta.

**Integridad transaccional (BD, suite `phase76`).** El `INSERT` que choca se ejecuta dentro de un subbloque con excepción (savepoint) y se comprueba, tras revertirlo: (a) `order_number_counters.last_number` igual que antes; (b) la siguiente alta recibe la referencia consecutiva, sin hueco; (c) `activity_log` tiene una sola entrada `order.created` para el pedido ganador; (d) `row_version` del ganador sin cambios.

**Concurrencia real (dos sesiones, job Database).** Un script de shell abre dos conexiones `psql`: la sesión A inserta con la clave K y espera (`pg_sleep`) sin confirmar; B intenta el mismo `INSERT` y debe **bloquearse** (el índice único espera a la transacción en curso); A confirma y B recibe `23505` solo entonces. Se comprueba un solo pedido, una referencia consumida y una sola actividad. Si A hace `ROLLBACK`, B inserta con éxito (la clave no queda quemada por un intento fallido).

**Concurrencia de aplicación (E2E Staging, `e2e/staging`).** Diez `POST /api/orders` simultáneos con la misma clave y contenido: exactamente un 201 y nueve 200 con `replay: true` e idéntico `id`/`reference`; una fila, una actividad. Con diez claves distintas: diez pedidos con referencias distintas y consecutivas.

**Replay y contrato (pruebas de la ruta, `lib/orders/`).** Mismo miembro y misma huella → 200 `replay: true`; otro miembro (mismo tenant) → 409 sin datos del pedido ajeno; misma clave con huella distinta → 422 `idempotency_key_reuse`; clave no UUID → 400; sin cabecera → igual que hoy; fallo de red simulado tras el `INSERT` (la respuesta no llega) y reintento → el mismo pedido.

**Pérdida de respuesta.** El caso de fondo del cambio: el cliente no recibe la respuesta del primer intento. Está cubierto por «replay» (el segundo intento es indistinguible de la pérdida) y por la prueba de aplicación.

## Orden de migración

A (aditiva): columnas, índice y `GRANT`. Después la aplicación que envía y lee la clave. Hasta entonces la aplicación vigente inserta sin las columnas nuevas y no se ve afectada. La obligatoriedad de la clave, si se decide, es otro change.

## Riesgos y preguntas abiertas

- Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior.
- **Decidido por N1 (02/12/2026):** el reintento de otro miembro con la misma clave responde 409.
- **Decidido por N1 (02/12/2026):** Kiosk y voz/IA quedan fuera del alcance inicial; tienen su propio flujo y se abrirían como change aparte si se demuestra duplicación.
- Un pedido creado antes del cambio no tiene clave: no se deduplica retroactivamente.
