## Contexto

- `billing_checkout_attempts.status` admite `creating`, `open`, `completed`, `expired`, `canceled` y `settled`. El paso a `expired` solo ocurre dentro de la preparación de un nuevo checkout del mismo tenant y modo (`expires_at + v_expiry_grace <= now()`), por lo que un abandono nunca caduca (migraciones `20261018160000` y `20261018170000`).
- `SUPPORTED_TYPES` del webhook no incluye `checkout.session.expired` (`lib/billing/webhook.ts`).
- Production (02/12/2026, solo lectura): 1 intento Live `open` vencido desde el 29/09/2026 y 1 `completed`; ningún tenant `pending_billing`.
- Ya existe un cron protegido por `CRON_SECRET` (`/api/internal/files/cleanup`, `vercel.json`).

## Decisiones

1. **Trabajo programado, no un evento nuevo del webhook.** Procesar `checkout.session.expired` obligaría a añadir el evento al endpoint en el panel de Stripe (cambio de configuración de Stripe) y no cubre los intentos que ya están vencidos. Un trabajo cubre ambos casos y no toca Stripe. Capa: BD (función) + ruta API protegida.
2. **Función de servicio `expire_abandoned_checkout_attempts_v1(p_limit int)`.** `SECURITY DEFINER`, `search_path` vacío, `EXECUTE` solo para `service_role`; reutiliza exactamente el criterio de la preparación de checkout (misma gracia) y limita el lote para no bloquear la tabla. Devuelve el número de intentos caducados y el conteo del informe.
3. **No llama a Stripe.** La sesión de Checkout expira por sí sola en Stripe; el job solo alinea el estado local.
4. **Altas pendientes: conservar 30 días e informar, sin borrar (D-12, SDD-038).** El tenant `pending_billing` de un checkout abandonado se conserva con su slug reservado durante 30 días (parámetro `p_pending_days`, 30 por defecto en la función y en la ruta). Pasado ese plazo solo se cuenta en el informe: no hay borrado automático, desactivación ni liberación del slug. Una eliminación posterior es manual y autorizada; si se liberase un slug, usaría el procedimiento de `add-tenant-slug-immutability`, no un `UPDATE`.
5. **Cron.** Una entrada nueva en `vercel.json` y una ruta bajo `/api/internal/billing/` con el mismo control de `CRON_SECRET` y comparación en tiempo constante que la ruta existente.

## Orden de migración

Una migración aditiva con la función. Después la ruta y la entrada de cron. Sin fase de retirada. Aplicar en Production exige autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior; cambiar `vercel.json` es infraestructura.

## Riesgos y preguntas abiertas

- Umbral de retención: 30 días, aprobado por Ruben (D-12). La implementación en borrador (#207) tenía 7 días por defecto y se alinea a 30.
- Periodicidad del cron: diaria (03:30 UTC en #207); el alta en `vercel.json` es infraestructura y exige autorización expresa.
- Decisión comercial aprobada: D-12 (SDD-038, 02/12/2026). No sustituye la autorización de la migración, de `vercel.json` ni del merge.
