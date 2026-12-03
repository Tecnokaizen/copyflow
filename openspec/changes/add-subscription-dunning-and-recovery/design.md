## Contexto

Estado observado el 02/12/2026 sobre `main` y Production (solo lectura):

- `past_due` cuenta como vigente en Checkout (`BIL-04`) y en la capacidad de almacenamiento (`BIL-09`), pero `tenant_has_feature` solo considera `active` y `trialing` (`BIL-08`): un tenant en `past_due` pierde ya hoy las funcionalidades del plan mientras mantiene el acceso y su cuota (OQ-18).
- El acceso lo gobierna `tenants.active` (`lib/tenant/inactive-gate.ts` en `proxy.ts`), no `subscriptions.status` (OQ-02).
- El webhook (`lib/billing/webhook.ts`) procesa `invoice.payment_failed` e `invoice.paid` releyendo la suscripción en Stripe; deduplica por evento (`claim_billing_webhook_event_v1`) y `sync_billing_subscription_v1` descarta como `stale` todo evento anterior al último aplicado (`provider_event_created_at`). `incomplete_expired` se guarda como `canceled` (`lib/billing/stripe-status.ts`).
- Production: una suscripción Pro live `active` (SUR4), una Basic live cancelada (`billing-sandbox`), `demo` con suscripción interna `mvp` y tres tenants sin suscripción. Ninguna `past_due`.
- Canales públicos: solo Kiosk (`POST /api/kiosk/orders`). No existe exportación dedicada de datos.

## Decisiones comerciales aprobadas (SDD-038, 02/12/2026)

- **D-1** Cortesía de 7 días desde el primer impago, configurable.
- **D-2** Restringido = lectura, facturación, recuperación del servicio y exportación autorizada de datos.
- **D-3** Correo al owner al impago, antes de restringir y al recuperar.
- **D-4** Suspender nuevas entradas operativas, Kiosk y entradas públicas durante la restricción, preservando datos.

## Decisiones técnicas

1. **`past_due_since` lo mantiene la BD, no el webhook.** Trigger `BEFORE INSERT OR UPDATE OF status` en `subscriptions` (`billing_private.tg_subscriptions_past_due_since`): al entrar en `past_due` o `unpaid` con `past_due_since` nulo, toma `provider_event_created_at` (o `now()` si falta); mientras siga en `past_due`, `unpaid`, `paused` o `canceled` no se mueve; `active` o `trialing` lo limpian. Cualquier escritor (webhook, operador) obtiene el mismo resultado.
2. **Idempotencia y orden en tres capas.** (a) Evento repetido: `claim_billing_webhook_event_v1` lo procesa una vez. (b) Evento desordenado: `sync_billing_subscription_v1` lo descarta como `stale` antes de escribir, así que el trigger no se ejecuta. (c) Nuevo intento de cobro: llega como otro `invoice.payment_failed` con la suscripción ya `past_due`; el trigger conserva el valor. La cortesía nunca se reinicia dentro de un episodio; un episodio termina solo al volver a `active` o `trialing`.
3. **Cortesía configurable en un solo valor.** `billing_private.dunning_settings` (fila única): `grace_days` = 7, `pre_restriction_notice_hours` = 48 y la bandera `enforcement_enabled` = false. Cambiarla recalcula el fin de todo episodio abierto, porque el fin se deriva (`past_due_since + grace_days`) y no se guarda. Escritura solo `service_role`.
4. **Estado de acceso derivado.** `resolve_tenant_billing_access_v1(p_tenant_id)` devuelve `state` (`normal`, `grace`, `restricted`), `reason`, `past_due_since`, `grace_ends_at` y `subscription_id`, con la tabla de transiciones de abajo. `SECURITY DEFINER`, `STABLE`, misma comprobación de membresía que `tenant_has_feature`. La lógica de la tabla vive en una función pura `billing_private.billing_access_state_v1(status, past_due_since, now, grace_days)` probada en SQL; `lib/billing/dunning/access-state.ts` replica solo el parseo y la aplicación de la bandera.
5. **Bandera en BD: `billing_private.dunning_settings.enforcement_enabled`** (false por defecto). Vive en la BD y no en una variable de entorno para que la respeten por igual la puerta de Kiosk (función SQL), la reserva de avisos y la puerta de la API, con una sola fuente. Con false el estado se calcula y se expone (`enforced: false`), pero ninguna puerta bloquea y no se reserva ningún aviso. Activarla en Production es una acción comercial con autorización propia.
6. **Puertas** (`lib/billing/dunning/guard.ts`, `proxy.ts`): (a) mutaciones de API (`POST`, `PUT`, `PATCH`, `DELETE`) de rutas operativas en host de tenant responden 402 `billing_restricted`, salvo la lista explícita de facturación, recuperación, sesión, invitaciones y Kiosk; (b) Kiosk: el envoltorio `public.submit_kiosk_order` responde `unavailable` (ruta: 503) antes de crear nada; (c) la UI muestra un aviso y deshabilita la creación. La puerta usa la lectura del estado y, ante error, no bloquea (mismo criterio de tolerancia que la puerta de inactivos, OQ-10); el bloqueo efectivo en BD por RLS queda fuera de este change.
7. **Avisos idempotentes** (`billing_private.dunning_notifications`): clave única (`subscription_id`, `kind`, `episode_started_at`) con `kind` en `payment_failed`, `restriction_imminent`, `service_restored`. Se reserva la fila (`claim`) antes de enviar con Resend y se marca `sent` o `failed`; solo el que reserva envía. `payment_failed` y `service_restored` los dispara el webhook tras sincronizar; `restriction_imminent` lo dispara el trabajo diario cuando faltan ≤ `pre_restriction_notice_hours`. `service_restored` solo se envía si hubo `payment_failed` en ese episodio.
8. **Alineación de OQ-18.** En cortesía, funcionalidades y cuota siguen como en `active` (la lectura única de `consolidate-tenant-entitlements` considera `past_due` en cortesía como vigente); en restringido, solo lectura.
9. **Reconciliación sin escritura** (`lib/billing/reconciliation.ts`, sin cambios).

## Tabla de transiciones (BIL-17)

Se evalúa por tenant; la fila de referencia es la suscripción vigente (`trialing`, `active`, `past_due`) si existe; si no, la más reciente que no sea `incomplete` (un checkout abandonado no tapa una cancelación); si solo hay `incomplete`, esa.

| Fila de referencia | Estado de acceso | `past_due_since` |
|---|---|---|
| `active` o `trialing` (cualquier proveedor) | `normal` | se limpia |
| vigente no Stripe (interna, piloto, `mvp`) | `normal` | — |
| `past_due`, dentro de la cortesía | `grace` | se fija en el primer impago |
| `past_due`, cortesía vencida | `restricted` | se conserva |
| `unpaid` (Stripe agotó reintentos) | `restricted` sin esperar | se conserva o se fija |
| `canceled` (incluye `incomplete_expired`) | `restricted`: lectura, facturación, recuperación con nueva suscripción y exportación | se conserva |
| `paused` | `restricted`; vuelve a `normal` al reanudarse | se conserva |
| `incomplete` | `normal` para facturación; manda la puerta de alta (`pending_billing`) | — |
| sin suscripciones | `normal` (fuera del ámbito del impago) | — |

Efecto sobre los tenants actuales al activar la bandera: SUR4 y `demo` siguen `normal`; `billing-sandbox` (Basic cancelada) pasaría a `restricted`; los tres sin suscripción, `normal`.

## Reconciliación en solo lectura: procedimiento previo (sin cambios)

Con acceso de lectura se comprobará, sin crear ni modificar nada: la suscripción Live existente; si existe en Stripe Test un precio Pro de 79 €/mes sin asociar en `billing_prices` (no crear duplicados); y que precios y suscripciones coinciden con Stripe por modo.

## Orden de migración y riesgos

Migración A (aditiva). Después código y bandera desactivada. Sin migración B. Aplicar en Production exige autorización independiente, backup B1.3 verificado (< 2 h) y verificación posterior; activar la bandera, otra.

- Riesgo: activar la bandera restringe de inmediato a `billing-sandbox` y a cualquier tenant con suscripción cancelada. Revisar la lista con `resolve_tenant_billing_access_v1` antes de activarla.
- Riesgo: la puerta de aplicación no cubre escrituras directas por PostgREST; el modo lectura estricto en BD (RLS) sería un change aparte.
- Pregunta para el arquitecto (N1): confirmar que `canceled` y `paused` entran en `restricted` y `unpaid` sin cortesía restante, como deriva de D-2.
- Pendiente: no existe exportación dedicada; «exportación autorizada» se limita hoy a lo que la lectura permite (listados, PDF y descarga de archivos).
