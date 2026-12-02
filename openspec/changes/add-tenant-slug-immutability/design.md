## Contexto

`tenants_update_owner_admin` permite a owner/admin actualizar cualquier columna de su fila y `authenticated` conserva `UPDATE` sobre la tabla. El slug alimenta:

- el host y los orígenes de confianza (`lib/tenant/hostname.ts`, `trusted-host.ts`, `trusted-origin.ts`, `app-origin.ts`);
- las URLs de invitación (`lib/tenant/invitation-url.ts`) y las públicas de Kiosk (`submit_kiosk_order(p_tenant_slug, …)`);
- el prefijo de referencia que `tg_assign_order_reference` y `tg_assign_quote_reference` toman del slug en el momento de insertar;
- borradores de sesión en el navegador (`lib/orders/session-draft.ts`).

Las referencias ya asignadas se guardan como texto y no cambian.

## Decisiones

1. **Trigger con marcador, no revocación por columnas.** `BEFORE UPDATE OF slug` en `public.tenants` rechaza con 42501 todo cambio de `slug` salvo que la transacción lleve `app.tenant_slug_change = 'validated'`, que solo fija `rename_tenant_slug_v1`. Mismo patrón que `app.order_lifecycle`. Conserva el resto de columnas editables sin mantener una lista de `GRANT` por columna. Capa: BD (función de trigger + trigger).
2. **Estricto para todos los roles, incluidos `service_role` y el propietario de la base de datos.** El diseño anterior dejaba pasar a `service_role` y a `postgres`; una excepción administrativa tenía que ser trazable y eso no lo era. Ahora una migración o un script que toque el slug debe pasar por el procedimiento y deja rastro. Coste: ninguna ruta de servicio puede renombrar «de pasada»; se comprueba que no existe ninguna.
3. **Procedimiento de operador `rename_tenant_slug_v1(p_tenant_id uuid, p_new_slug text, p_authorization_ref text, p_reason text)`.** `SECURITY DEFINER`, `search_path` vacío, `EXECUTE` revocado a `public`, `anon` y `authenticated`, concedido solo a `service_role`. Exige referencia y motivo no vacíos; bloquea la fila (`FOR UPDATE`); si el slug nuevo es el actual devuelve replay sin escribir; valida `tenants_slug_format`, la lista reservada y `tenants_slug_unique`. La lista reservada vive hoy dentro de `create_organization` (OQ-12): se reutiliza el mismo conjunto de valores y se deja anotado que unificarla es otro change.
4. **Auditoría en tabla propia.** `tenant_slug_changes (id, tenant_id, old_slug, new_slug, authorization_ref, reason, changed_at)`; RLS activada sin políticas para clientes; trigger que prohíbe `UPDATE` y `DELETE`. No se usa `activity_log` porque exige un `user_id` autenticado y aquí el actor es el operador con service role. `authorization_ref` apunta a la decisión que lo permite (SDD-nnn o PR).
5. **Sin ruta ni pantalla.** El procedimiento no se expone en `app/api/**`. Se invoca desde el SQL editor o un script de operador con service role. Cada uso en Production es una operación sensible que requiere autorización expresa de Ruben.
6. **Efectos de un renombrado, a verificar antes de cada uso.** El host anterior deja de resolver y no hay redirección; las invitaciones y URLs de Kiosk ya enviadas dejan de funcionar; las referencias nuevas usan el prefijo nuevo y las antiguas conservan el suyo. El procedimiento no intenta compensar nada de eso.

7. **Número de suite.** `phase77_…`: `phase72`–`phase76` ya están asignados a otros changes abiertos (registro de actividad, desarchivado, expiración de checkouts, idempotencia).
8. **Qué no rompe, verificado.** Búsqueda del 02/12/2026 de `UPDATE … tenants … slug`, `set slug =` y `.update({… slug …})` en `app/`, `lib/`, `scripts/`, `supabase/` (migraciones, seeds y suites), `e2e/`, `infra/`, `ci/` y `docs/`: sin resultados. Las altas (`create_organization`) hacen `INSERT`, no `UPDATE`, y el trigger es `BEFORE UPDATE OF slug`: no las afecta.

## Orden de migración

Una migración aditiva (tabla, función del procedimiento, función de trigger y triggers). No hay fase de retirada. Rollback: `DROP TRIGGER`, `DROP FUNCTION` y `DROP TABLE` (conservar la tabla si ya contiene filas).

## Riesgos y preguntas abiertas

- Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior (patrón SDD-027).
- Si algún script de operador **externo al repositorio** actualiza `tenants.slug`, dejará de funcionar: en el repositorio no hay ninguno (decisión 8); confirmar con el operador antes de aplicar.
- Decisión del arquitecto: confirmar que cerrar también `service_role` y el propietario de la base de datos es lo deseado (recomendado, por la trazabilidad exigida).
