## Contexto

`archive_order(p_order_id, p_tenant_id)` bloquea el pedido (`FOR UPDATE`), exige estado cerrado o cancelado y fija `archived_at` bajo el marcador `app.order_lifecycle`; está abierta a owner, admin, manager y staff. `tg_orders_lifecycle_guard` rechaza cualquier otro cambio de `archived_at` con 42501. `tg_activity_log_order_archived` solo registra la transición de `archived_at` nulo a no nulo, por lo que un desarchivado hoy no dejaría rastro. El saldo pendiente es `total_amount` menos la suma de cobros no anulados (`order_payments.voided_at is null`); con total sin definir no hay saldo calculable.

Datos de Production (02/12/2026, solo lectura): 605 pedidos activos y 10 archivados, ninguno archivado con saldo pendiente. Roles activos: 7 owner, 2 admin, 3 manager, 7 staff, 1 viewer.

## Decisiones

1. **RPC nueva, no apertura del trigger.** `unarchive_order_v1` repite el patrón de `archive_order` (rol, bloqueo `FOR UPDATE`, marcador `app.order_lifecycle`, `search_path` vacío). Capa que lo garantiza: BD.
2. **Roles del desarchivado: solo owner y admin.** Archivar sigue abierto a staff y manager; deshacerlo es más restrictivo para limitar el daño de un uso erróneo. **Manager queda fuera por ahora.** La necesidad operativa no está demostrada: hay 3 managers y solo 10 pedidos archivados en total, sin saldo. Un archivado erróneo de un manager se recupera pidiéndolo a un admin. Si la operación lo pide, se añade manager con un `change-*` N1 de una línea en `unarchive_order_v1` y `ORD-07`; no hay que rediseñar nada.
3. **Qué se preserva.** El desarchivado solo escribe `archived_at` (a nulo) y `updated_at`. La referencia se asigna al insertar (`tg_assign_order_reference`, `order_number_counters`) y no se toca ni se reutiliza. Estado, cobros (`order_payments`, que nunca se borran: se anulan), justificantes (`payment_receipt_protected`, `order_payment_immutable`) y actividad anterior permanecen. `bump_row_version` incrementa la versión: una ficha abierta recibirá `ORDER_STALE` y recargará, como con cualquier otra edición.
4. **Efectos al desarchivar.** El pedido reaparece en las vistas operativas (`archived_at is null`) y vuelve a admitir ediciones, cobros y archivos según `ORD-05`, porque el rechazo `order is archived` desaparece. No cambia de estado ni se reabre: si procede, se cambia el estado después con las reglas habituales.
5. **Auditoría con un trigger nuevo.** `tg_activity_log_order_unarchived` registra `order.unarchived` (valores anterior y nuevo de `archived_at`, referencia y estado) en la transición inversa, con el patrón de `tg_activity_log_order_archived` (`SECURITY DEFINER`, `search_path` vacío, exige miembro del tenant). Se prefiere trigger nuevo a modificar el existente: es aditivo y cubre cualquier ruta futura.
6. **Aviso de saldo con `archive_order_v2`, no extendiendo `archive_order`.**
   - Añadir un parámetro con valor por defecto a `archive_order` crea una sobrecarga junto a la de dos argumentos y una llamada de dos argumentos pasa a ser ambigua (error «function is not unique»); cambiar o retirar la firma existente rompe a la aplicación desplegada, que llama con `p_order_id` y `p_tenant_id`.
   - Cambiar el **contrato** de `archive_order` (devolver `pending_balance`) haría que la versión actual de la aplicación recibiera una respuesta que no sabe interpretar.
   - La regla del proyecto es expand/contract: migración A aditiva → código → migración B de retirada. `archive_order_v2(p_order_id, p_tenant_id, p_confirm_pending_balance boolean default false)` cumple eso y deja `archive_order` intacta; es el mismo patrón que ya usan `*_v2` en el esquema (`change_order_status_v2`, `record_order_payment` de 7 argumentos).
   - **La RPC antigua no puede ser una vía para eludir la guarda** (decisión N1 del 02/12/2026, verificada: `authenticated` conserva `EXECUTE` sobre `archive_order(uuid, uuid)` y podría llamarla por PostgREST). La misma migración la redefine con la misma firma y permisos pero **fallando cerrada**: con saldo pendiente lanza `P0001` y no escribe; sin saldo, con total sin definir o ya archivado se comporta exactamente como antes. No tiene parámetro de confirmación, de modo que solo `archive_order_v2(…, true)` archiva con saldo. La aplicación desplegada recibe un error genérico en lugar de archivar sin aviso: es la ventana de compatibilidad y hoy ningún pedido archivado tiene saldo (10 archivados, 0 con saldo).
   - Coste: dos funciones conviven una ventana; la migración B (retirar `archive_order`) es otro change con su autorización.
   - `archive_order_v2` conserva la idempotencia: un pedido ya archivado devuelve `replay` antes de comprobar el saldo.
7. **No bloquear, avisar.** Con confirmación explícita el archivado con saldo sigue siendo posible: hay pedidos cancelados con señal cobrada. La respuesta `pending_balance` incluye total, cobrado y pendiente.

8. **Contrato de la ruta.** Desarchivar es `PATCH /api/orders/[id]/unarchive` (cambia un atributo del pedido, no crea un recurso). Archivar con saldo sin confirmar responde 409 `{code:"pending_balance", pending_balance:{total, collected, pending}}`; la confirmación se envía con `?confirm_pending_balance=true`, nunca por defecto.
9. **Total sin definir: sin aviso.** Sin `total_amount` no hay importe contra el que comparar, por lo que `archive_order_v2` no avisa. Cerrado como aceptable en este diseño (revisable por N1).

## Orden de migración

A (aditiva): `unarchive_order_v1`, `archive_order_v2` y el trigger de auditoría. Después, la aplicación que usa ambas RPC. Hasta entonces la aplicación vigente usa `archive_order` sin cambios. B (retirada de `archive_order`): change aparte, tras la ventana de compatibilidad y con su propia autorización.

## Riesgos y preguntas abiertas

- Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior.
- Pedido con total sin definir: sin aviso de saldo por no haber importe. Confirmar que es aceptable.
- La confirmación de `archive_order_v2` es una confirmación del cliente, no una barrera de permisos: cualquier miembro autorizado a archivar puede enviarla (decisión N1: «confirmación explícita»).
- Un pedido archivado con saldo antes del cambio no se reevalúa: el aviso solo actúa al archivar.
