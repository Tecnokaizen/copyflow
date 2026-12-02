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

La auditoría de lanzamiento tiene dos meses: lo ya resuelto se descarta al redactar la baseline.

## Baselines P0 (SDD-034)

Preguntas de `platform-security` y `ops-release`. Tabla propia para no solapar con las filas OQ-09…OQ-22 de los carriles A, B y C.

| ID | Capacidad | Pregunta | Nivel | Origen |
|---|---|---|---|---|
| OQ-30 | `platform-security` | `anon` conserva `REFERENCES` y `TRIGGER` sobre `public.order_files` y `public.stores` en Production (consulta de solo lectura, 02/12/2026). La invariante de CI solo mira SELECT/INSERT/UPDATE/DELETE/TRUNCATE. Explotabilidad sin verificar. Decidir si se revocan y si la invariante los cubre | N2 | Baseline `platform-security` (SDD-034) |
| OQ-31 | `ops-release` | La regla `public-grant` del migration guard solo detecta `GRANT … TO anon/public`; no cubre los privilegios por defecto del esquema, posible origen de OQ-30 (sin confirmar). Decidir si se amplía | N1 | Baseline `ops-release` (SDD-034) |
| OQ-32 | `platform-security` | `api-route-guards.test.ts` comprueba que cada ruta *llama* a una guarda, no que use su resultado ni que cubra todos los métodos. Decidir si basta o hace falta prueba de comportamiento | N1 | Baseline `platform-security` (SDD-034) |
| OQ-33 | `ops-release` | `MANUAL_SUITES.md` mantiene suites fuera de CI: `phase2a_users_permissions`, `quick_order_layout_v1`, `phase7_team_roles_operative` (falla en CI con `not authenticated`) y `phase58_order_direct_write_guard_api`. Sus capacidades no tienen verificación registrada | N1 | Baseline `ops-release` (SDD-034); `MANUAL_SUITES.md` |

## Deuda técnica conocida

| ID | Asunto | Observación |
|---|---|---|
| DT-01 | Cobertura Stripe E2E | Aplazada por decisión previa; ajena a SEC-2 |
| DT-02 | QA-12 (Kiosk con zona horaria) | Aplazado; ajeno a SEC-2 |
| DT-03 | Vigilancia de la primera invitación real (SEC-2) | El flujo de crear/reenviar invitación con la migración aplicada no se ha ejercitado en Production; validado en Staging. Revisar los logs de la primera invitación real |
