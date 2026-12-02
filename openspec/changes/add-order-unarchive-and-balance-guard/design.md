## Contexto

`archive_order(p_order_id, p_tenant_id)` bloquea el pedido, exige estado cerrado o cancelado y fija `archived_at` bajo el marcador `app.order_lifecycle`. `tg_orders_lifecycle_guard` rechaza cualquier otro cambio de `archived_at` con 42501. El saldo pendiente es `total_amount` menos la suma de pagos no anulados; con total sin definir no hay saldo calculable.

## Decisiones

1. **RPC nueva, no apertura del trigger.** `unarchive_order_v1` repite el patrón de `archive_order` (rol, bloqueo `FOR UPDATE`, marcador, `search_path` vacío). Capa que lo garantiza: BD.
2. **Roles del desarchivado: owner, admin y manager.** Archivar sigue abierto a `staff`; deshacerlo es más restrictivo para limitar el daño de un uso erróneo. Decisión del arquitecto.
3. **Idempotente:** desarchivar un pedido que no está archivado devuelve `replay: true` sin escribir. Al desarchivar el pedido vuelve a ser editable con la regla de `ORD-05`; su estado no cambia.
4. **Aviso de saldo con `archive_order_v2`.** Un parámetro `p_confirm_pending_balance boolean default false`; si hay saldo y no se confirma, devuelve `pending_balance` con total, cobrado y pendiente sin escribir. Se prefiere una función nueva a cambiar la firma para que la versión anterior de la app siga funcionando durante el despliegue.
5. **No bloquear, avisar.** Archivar con saldo sigue siendo posible tras confirmación explícita: hay pedidos cancelados con señal cobrada que se archivan con saldo legítimo.
6. **Auditoría:** el desarchivado queda registrado en `activity_log` con el mismo patrón que `tg_activity_log_order_archived`.

## Orden de migración

Una migración aditiva con las dos funciones. Orden de despliegue: migración primero; después la aplicación que llama a `archive_order_v2` y a `unarchive_order_v1`. Hasta entonces la aplicación vigente usa `archive_order` sin cambios.

## Riesgos y preguntas abiertas

- Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior.
- Decisión del arquitecto: roles del desarchivado (opción recomendada: owner, admin, manager) y si `archive_order` se retira tras la ventana de compatibilidad.
- Un pedido con total sin definir no genera aviso de saldo (no hay importe): confirmar que es aceptable.
