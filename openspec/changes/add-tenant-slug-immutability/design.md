## Contexto

`tenants_update_owner_admin` permite a owner/admin actualizar cualquier columna de su fila y `authenticated` conserva `UPDATE` sobre la tabla. El slug alimenta el host (`lib/tenant/hostname.ts`) y el prefijo de referencia (`tg_assign_order_reference`, `tg_assign_quote_reference`).

## Decisiones

1. **Trigger, no revocación por columnas.** Un trigger `BEFORE UPDATE OF slug` en `public.tenants` conserva el resto de columnas editables sin tener que mantener una lista de `GRANT` por columna que cada columna nueva deba actualizar. Capa que lo garantiza: BD (función de trigger + trigger).
2. **Mismo criterio que `trg_tenants_active_immutable`:** rechazar solo cuando `auth.uid() is not null` (cliente con JWT); las rutas de servicio y el propietario de la base de datos no pasan por esta restricción. Así un renombrado excepcional sigue siendo posible como operación de operador revisada, sin abrirlo a clientes.
3. **Función con `search_path` vacío y `EXECUTE` solo para `postgres`**, como el resto de funciones de trigger (`20260925150000_harden_security_definer_trigger_execute_v1`).
4. **Sin cambios de aplicación:** ninguna ruta escribe `slug`; la API devolverá el error de PostgREST de forma natural.

## Orden de migración

Una migración aditiva (función + trigger). No hay fase de retirada. Rollback: `DROP TRIGGER` + `DROP FUNCTION`.

## Riesgos y preguntas abiertas

- Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior (patrón SDD-027).
- Decisión del arquitecto: confirmar que el propietario de la base de datos y `service_role` conservan la capacidad de renombrar (opción recomendada) frente a bloquearlos también.
