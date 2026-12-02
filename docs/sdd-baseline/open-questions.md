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
| OQ-20 | `orders-core` | No existe desarchivado de pedidos ni aviso de saldo pendiente al archivar: `archive_order` solo comprueba estado terminal y rol (verificado en Production el 02/12/2026). Candidato: change `add-order-unarchive-and-balance-guard` | N1 | Auditoría 13/10 (FN-1) · SDD inverso (R-02) |
| OQ-21 | `orders-core` | El alta (`POST /api/orders`) no es idempotente: un reintento tras un fallo de red puede crear un pedido duplicado | N1 | Auditoría 13/10 (FN-3) · SDD inverso (R-03) |
| OQ-22 | `orders-finance` | Un justificante solo puede enlazarlo el usuario que lo subió (`uploaded_by = auth.uid()` en el trigger de cobros): un manager no puede registrar un cobro con justificante subido por otro. Confirmar si es intencionado | N2 | SDD inverso (BR-18) |
| OQ-07 | `billing-plans` | Ledger de IA (BR-32): sin capacidad propia hasta decidir `ai-voice-orders` | N2 | Plan de implantación SDD, §7 |
| OQ-08 | `billing-plans` | Stripe Live diferido (cuenta definitiva pendiente). Disponibilidad «Desactivado» hasta una autorización sensible independiente | N2 | Decisión previa |

La auditoría de lanzamiento tiene dos meses: lo ya resuelto se descarta al redactar la baseline.

## Deuda técnica conocida

| ID | Asunto | Observación |
|---|---|---|
| DT-01 | Cobertura Stripe E2E | Aplazada por decisión previa; ajena a SEC-2 |
| DT-02 | QA-12 (Kiosk con zona horaria) | Aplazado; ajeno a SEC-2 |
| DT-03 | Vigilancia de la primera invitación real (SEC-2) | El flujo de crear/reenviar invitación con la migración aplicada no se ha ejercitado en Production; validado en Staging. Revisar los logs de la primera invitación real |
