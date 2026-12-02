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

## Orden de migración

A (aditiva): columnas, índice y `GRANT`. Después la aplicación que envía y lee la clave. Hasta entonces la aplicación vigente inserta sin las columnas nuevas y no se ve afectada. La obligatoriedad de la clave, si se decide, es otro change.

## Riesgos y preguntas abiertas

- Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior.
- **Pregunta N1:** ¿el reintento de otro miembro con la misma clave debe ser 409 (propuesto) o devolver el pedido? Se propone 409 por no exponer datos.
- **Pregunta N1:** ¿alcance a las altas de Kiosk y de voz/IA? Se deja fuera: tienen su propio flujo y su propia clave natural; se abriría como change aparte si se demuestra duplicación.
- Un pedido creado antes del cambio no tiene clave: no se deduplica retroactivamente.
