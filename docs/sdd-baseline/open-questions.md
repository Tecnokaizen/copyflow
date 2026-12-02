# Preguntas abiertas y deuda técnica

Un comportamiento observado sospechoso no es requisito: se registra aquí y la baseline sigue sin él. Cada entrada indica la capacidad, el nivel de aprobación que exige resolverla y su origen. Cuando se resuelve, pasa a un change y se elimina de esta lista.

## Preguntas abiertas

| ID | Capacidad | Pregunta | Nivel | Origen |
|---|---|---|---|---|
| OQ-01 | `billing-plans` | Los precios de los planes viven en Stripe: ¿se fijan alguna vez como requisito o se mantienen como configuración externa? | N2 | Plan de implantación SDD, §7.1 |
| OQ-02 | `billing-plans` | Acceso según estado de suscripción. Reconfirmado el 02/12/2026 sobre `f3084b1`: el acceso del tenant depende de `tenants.active`, no de `subscriptions.status` (`lib/tenant/current-tenant.ts` lo declara expresamente), así que `canceled` o `past_due` no retiran el acceso. Decidir si es la política comercial o falta un change | N2 | Auditoría de lanzamiento (01/10) · baseline-billing-plans-01 |
| OQ-05 | `onboarding` | Limpieza de checkouts abandonados. Reconfirmado el 02/12/2026: no hay job ni función de caducidad para tenants `pending_billing` ni para intentos `open` (`billing_checkout_attempts`, `expires_at` sin consumidor). Production no tiene hoy tenants pendientes | N2 | Auditoría de lanzamiento (01/10) · baseline-onboarding-01 |
| OQ-06 | `files-storage` | Comportamiento «fail-open» señalado en la baseline mínima de `files-storage` (FIL-01/02): decidir si es intencionado antes de convertirlo en requisito | Por clasificar | Plan de implantación SDD, §7 |
| OQ-20 | `orders-core` | No existe desarchivado de pedidos ni aviso de saldo pendiente al archivar: `archive_order` solo comprueba estado terminal y rol (verificado en Production el 02/12/2026). Candidato: change `add-order-unarchive-and-balance-guard` | N1 | Auditoría 13/10 (FN-1) · SDD inverso (R-02) |
| OQ-21 | `orders-core` | El alta (`POST /api/orders`) no es idempotente: un reintento tras un fallo de red puede crear un pedido duplicado | N1 | Auditoría 13/10 (FN-3) · SDD inverso (R-03) |
| OQ-22 | `orders-finance` | Un justificante solo puede enlazarlo el usuario que lo subió (`uploaded_by = auth.uid()` en el trigger de cobros): un manager no puede registrar un cobro con justificante subido por otro. Confirmar si es intencionado | N2 | SDD inverso (BR-18) |
| OQ-07 | `billing-plans` | Ledger de IA (BR-32): sin capacidad propia hasta decidir `ai-voice-orders` | N2 | Plan de implantación SDD, §7 |
| OQ-13 | `billing-plans` | `billing_prices` de Production (02/12/2026) tiene Basic en Test y Basic y Pro en Live, y ninguna fila de Pro en Test. Falta comprobar en Stripe Test, en solo lectura, si existe un precio Pro de 79 €/mes sin asociar; no crear precios duplicados. Sin conexión de lectura a Stripe en esta sesión (conector `connect_incomplete`). Lo cubre `add-subscription-dunning-and-recovery` (tarea 1.2). Reconciliación de solo lectura (02/12/2026, SDD-035): el conector de Stripe solo expone la cuenta live, así que Stripe Test es inaccesible desde aquí y la comprobación de la tarea 1.2 sigue pendiente; requiere acceso de Ruben al sandbox. No se ha creado ningún precio | N2 | baseline-billing-plans-01 |
| OQ-14 | `billing-plans` | Las filas Live de Production son una suscripción Pro `active` (fin de periodo 16/12/2026), una Basic Live cancelada, un intento `completed` y un intento `open` vencido (02/12/2026), con Stripe Live consignado como diferido (OQ-08). Confirmar en Stripe, sin modificar nada, su estado real y el modo configurado antes de dar la disponibilidad «Production». Reconciliación de solo lectura (02/12/2026, SDD-035): la suscripción Pro `active`, la suscripción Basic cancelada y los dos precios live existen en la cuenta Stripe Live y coinciden con `subscriptions` y `billing_prices`. Queda decidir si ese uso live es intencionado frente a «Stripe Live diferido» (OQ-08). No se ha modificado ninguna suscripción | N2 | baseline-billing-plans-01 |
| OQ-15 | `billing-plans` | `billing_prices` solo contiene precios mensuales; sin precio anual aunque el intervalo se valida contra una lista fija. Decidir si se ofrece intervalo anual | N2 | baseline-billing-plans-01 |
| OQ-16 | `billing-plans` | Plan `mvp` (0,00 €, activo) sin precio de Stripe ni camino de contratación; hay una suscripción interna `active`. Se mantiene como candidato a plan interno: no se cambia nada hasta decidir si sale del catálogo vendible | N2 | baseline-billing-plans-01 |
| OQ-17 | `billing-plans` | Las funcionalidades `core_clients`, `core_orders` y `core_team` figuran en `plan_features` pero no se halló consumo en `lib/` ni `app/`: no limitan nada. Decidir si deben aplicarse o retirarse | N2 | baseline-billing-plans-01 |
| OQ-18 | `billing-plans` | Inconsistencia sobre `past_due`: cuenta como vigente en Checkout (BIL-04) y en la capacidad de almacenamiento (BIL-09), pero `tenant_has_feature` solo resuelve funcionalidades con `active` o `trialing` (BIL-08); un tenant en `past_due` pierde ya funcionalidades de plan y conserva acceso y cuota. Lo recoge `add-subscription-dunning-and-recovery` | N2 | baseline-billing-plans-01 |
| OQ-08 | `billing-plans` | Stripe Live diferido (cuenta definitiva pendiente). Disponibilidad «Desactivado» hasta una autorización sensible independiente | N2 | Decisión previa |
| OQ-09 | `platform-tenancy` | `tenants.slug` es modificable por owner/admin vía PostgREST: `authenticated` conserva `UPDATE` sobre `tenants` y la política `tenants_update_owner_admin` no restringe columnas; no hay trigger sobre `slug`. Verificado en Production el 02/12/2026. El slug es el host del tenant y el prefijo de la referencia de pedidos. Lo resuelve `add-tenant-slug-immutability` | N1 | Auditoría SDD inverso (R-05/DB-A), reconfirmado en `baseline-platform-tenancy-01` |
| OQ-10 | `platform-tenancy` | La puerta de tenant inactivo del proxy ignora los errores de lectura de `tenants` (registra y continúa). El contexto de tenant sigue siendo fail-closed en `getCurrentTenant` (`active = true`); decidir si la puerta debe ser también fail-closed | N1 | `baseline-platform-tenancy-01` |
| OQ-11 | `platform-tenancy` | `tenant_domains` es editable por owner/admin con `verified` autodeclarado y los dominios propios no se resuelven (se clasifican no confiables). Decidir si se retira la edición o se implementa la verificación | N1 | Auditoría SDD inverso (R-06/DB-B), `baseline-platform-tenancy-01` |
| OQ-12 | `platform-tenancy` | `create_internal_organization_v1` (solo `service_role`) no aplica la lista de slugs reservados que sí aplica `create_organization`. Decidir si es intencionado | N1 | `baseline-platform-tenancy-01` |

La auditoría de lanzamiento tiene dos meses: lo ya resuelto se descarta al redactar la baseline.

## Baselines P0 (SDD-034)

Preguntas de `platform-security` y `ops-release`. Tabla propia para no solapar con las filas OQ-09…OQ-22 de los carriles A, B y C.

| ID | Capacidad | Pregunta | Nivel | Origen |
|---|---|---|---|---|
| OQ-30 | `platform-security` | `anon` conserva `REFERENCES` y `TRIGGER` sobre `public.order_files` y `public.stores` en Production (consulta de solo lectura, 02/12/2026). La invariante de CI solo mira SELECT/INSERT/UPDATE/DELETE/TRUNCATE. Explotabilidad sin verificar. Decidir si se revocan y si la invariante los cubre **Decisión SDD-036 (02/12/2026):** favorable a revocar los privilegios innecesarios y corregir los privilegios por defecto. Change propuesto `revoke-anon-structural-table-privileges` y `extend-grant-guard-default-privileges`; implementación en preparación, sin ejecutar en Production hasta autorización expresa de Ruben. | N2 | Baseline `platform-security` (SDD-034) |
| OQ-31 | `ops-release` | La regla `public-grant` del migration guard solo detecta `GRANT … TO anon/public`; no cubre los privilegios por defecto del esquema, posible origen de OQ-30 (sin confirmar). Decidir si se amplía | N1 | Baseline `ops-release` (SDD-034) |
| OQ-32 | `platform-security` | `api-route-guards.test.ts` comprueba que cada ruta *llama* a una guarda, no que use su resultado ni que cubra todos los métodos. Decidir si basta o hace falta prueba de comportamiento | N1 | Baseline `platform-security` (SDD-034) |
| OQ-33 | `ops-release` | `MANUAL_SUITES.md` mantiene suites fuera de CI: `phase2a_users_permissions`, `quick_order_layout_v1`, `phase7_team_roles_operative` (falla en CI con `not authenticated`) y `phase58_order_direct_write_guard_api`. Sus capacidades no tienen verificación registrada | N1 | Baseline `ops-release` (SDD-034); `MANUAL_SUITES.md` |
| OQ-37 | `ops-release` | No hay restauración verificada de un dump real de Production: los lotes B1.3 (30/11 y 01/12) acreditan que el backup se produce y su manifiesto está completo, y el simulacro de CI acredita que el procedimiento restaura, pero ninguno restaura un dump de Production en un destino aislado. Decidir si se programa un simulacro periódico, con qué destino y responsable **Decisión SDD-036:** preparar la restauración trimestral en un entorno temporal aislado. Change `add-quarterly-restore-drill` (OPS-08); destino y primera ejecución los decide y autoriza Ruben. | N2 | OPS-07 (SDD-035); informes SDD-005 y SDD-029 |

## Baselines P1 (SDD-035)

Preguntas de las diez baselines restantes. Tabla propia para no solapar con las secciones de los carriles ni con P0.

| ID | Capacidad | Pregunta | Nivel | Origen |
|---|---|---|---|---|
| OQ-34 | `auth-session`, `access-control` | Las rutas de API responden 401 sin sesión solo en 24 rutas que usan `requireCurrentAccess`; otras 55 usan `getCurrentContext` y no distinguen sesión ausente de acceso denegado. Decidir si se unifica la política 401/403 **Decisión SDD-036:** 401 sin autenticación o sesión válida; 403 autenticado sin permisos; 404 cuando proceda proteger la existencia del recurso; 503 ante indisponibilidad temporal. Change `change-api-auth-status-policy` (M-C; cada lote exige autorización). | N1 | Baseline `auth-session` (SDD-035) |
| OQ-35 | `kiosk` | El inventario describe Kiosk como «dormido», pero Production tiene un canal `kiosk` activo en una organización y un pedido kiosk (consulta de solo lectura, 02/12/2026). No existe feature de plan `kiosk`. Confirmar si el uso es intencionado y verificar el secreto de firma en Vault y las reglas WAF de Vercel antes de comercializarlo **Finalidad identificada (SDD-036, solo lectura):** el canal activo es de la organización `demo` (creada el 05/09/2026; canal el 17/09; un pedido kiosk el 18/09), coherente con una demostración o QA de Kiosk V1; sin indicio de uso por clientes. No se modifica. Quedan pendientes la verificación del secreto de firma y las reglas WAF antes de comercializarlo. | N2 | Baseline `kiosk` (SDD-035) |
| OQ-36 | `activity-audit` | Ningún test afirma que `authenticated` no pueda insertar, actualizar ni borrar en `activity_log`; solo se comprobó el privilegio en Production (solo `SELECT`). Decidir si se añade una prueba de denegación a la invariante de CI **Decisión SDD-036:** incorporar la prueba de denegación de escritura directa en `activity_log`. Change `add-activity-log-write-denial-test` (M-A). | N1 | Baseline `activity-audit` (SDD-035) |

## Deuda técnica conocida

| ID | Asunto | Observación |
|---|---|---|
| DT-01 | Cobertura Stripe E2E | Aplazada por decisión previa; ajena a SEC-2 |
| DT-02 | QA-12 (Kiosk con zona horaria) | Aplazado; ajeno a SEC-2 |
| DT-03 | Vigilancia de la primera invitación real (SEC-2) | El flujo de crear/reenviar invitación con la migración aplicada no se ha ejercitado en Production; validado en Staging. Revisar los logs de la primera invitación real |
