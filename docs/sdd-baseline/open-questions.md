# Preguntas abiertas y deuda técnica

Un comportamiento observado sospechoso no es requisito: se registra aquí y la baseline sigue sin él. Cada entrada indica la capacidad, el nivel de aprobación que exige resolverla y su origen. Cuando se resuelve, pasa a un change y se elimina de esta lista.

## Preguntas abiertas

| ID | Capacidad | Pregunta | Nivel | Origen |
|---|---|---|---|---|
| OQ-01 | `billing-plans` | Los precios de los planes viven en Stripe: ¿se fijan alguna vez como requisito o se mantienen como configuración externa? | N2 | Plan de implantación SDD, §7.1 |
| OQ-02 | `billing-plans` | Acceso según estado de suscripción: la auditoría de lanzamiento del 01/10 indicaba que ningún estado de Stripe retira el acceso. Reconfirmar contra el código actual | N2 | Auditoría de lanzamiento 01/10 (reconfirmar en `baseline-billing-plans-01`) |
| OQ-03 | `billing-plans` | Reactivación tras cancelar: la auditoría indicaba que requería SQL manual. Reconfirmar | N2 | Ídem |
| OQ-04 | `billing-plans`, `files-storage` | Cuota de almacenamiento explícita: la auditoría indicaba que la cuota desaparecía al cancelar (`add-explicit-storage-quota`). Reconfirmar | N2 | Ídem |
| OQ-05 | `onboarding` | Limpieza de checkouts abandonados. Reconfirmar si sigue pendiente | N2 | Ídem |
| OQ-06 | `files-storage` | Comportamiento «fail-open» señalado en la baseline mínima de `files-storage` (FIL-01/02): decidir si es intencionado antes de convertirlo en requisito | Por clasificar | Plan de implantación SDD, §7 |
| OQ-07 | `billing-plans` | Ledger de IA (BR-32): sin capacidad propia hasta decidir `ai-voice-orders` | N2 | Plan de implantación SDD, §7 |
| OQ-08 | `billing-plans` | Stripe Live diferido (cuenta definitiva pendiente). Disponibilidad «Desactivado» hasta una autorización sensible independiente | N2 | Decisión previa |
| OQ-09 | `platform-tenancy` | `tenants.slug` es modificable por owner/admin vía PostgREST: `authenticated` conserva `UPDATE` sobre `tenants` y la política `tenants_update_owner_admin` no restringe columnas; no hay trigger sobre `slug`. Verificado en Production el 02/12/2026. El slug es el host del tenant y el prefijo de la referencia de pedidos. Lo resuelve `add-tenant-slug-immutability` | N1 | Auditoría SDD inverso (R-05/DB-A), reconfirmado en `baseline-platform-tenancy-01` |
| OQ-10 | `platform-tenancy` | La puerta de tenant inactivo del proxy ignora los errores de lectura de `tenants` (registra y continúa). El contexto de tenant sigue siendo fail-closed en `getCurrentTenant` (`active = true`); decidir si la puerta debe ser también fail-closed | N1 | `baseline-platform-tenancy-01` |
| OQ-11 | `platform-tenancy` | `tenant_domains` es editable por owner/admin con `verified` autodeclarado y los dominios propios no se resuelven (se clasifican no confiables). Decidir si se retira la edición o se implementa la verificación | N1 | Auditoría SDD inverso (R-06/DB-B), `baseline-platform-tenancy-01` |
| OQ-12 | `platform-tenancy` | `create_internal_organization_v1` (solo `service_role`) no aplica la lista de slugs reservados que sí aplica `create_organization`. Decidir si es intencionado | N1 | `baseline-platform-tenancy-01` |

La auditoría de lanzamiento tiene dos meses: lo ya resuelto se descarta al redactar la baseline.

## Deuda técnica conocida

| ID | Asunto | Observación |
|---|---|---|
| DT-01 | Cobertura Stripe E2E | Aplazada por decisión previa; ajena a SEC-2 |
| DT-02 | QA-12 (Kiosk con zona horaria) | Aplazado; ajeno a SEC-2 |
| DT-03 | Vigilancia de la primera invitación real (SEC-2) | El flujo de crear/reenviar invitación con la migración aplicada no se ha ejercitado en Production; validado en Staging. Revisar los logs de la primera invitación real |
