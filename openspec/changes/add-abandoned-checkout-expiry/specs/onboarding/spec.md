## ADDED Requirements

### Requirement: ONB-05 Caducidad de intentos de checkout abandonados
Gestcopy SHALL mark as `expired`, through a scheduled job protected by a secret, every checkout attempt in `creating` or `open` whose `expires_at` plus the existing grace has passed, in both Stripe modes, without requiring the tenant to start another checkout. The job MUST NOT call Stripe and MUST NOT touch attempts in other statuses.

#### Scenario: Intento abandonado
- **WHEN** the job runs and an `open` attempt is past its expiry plus grace
- **THEN** the attempt becomes `expired` and other attempts are unchanged

#### Scenario: Llamada sin secreto
- **WHEN** the job route is called without the valid secret
- **THEN** the request is rejected and no attempt is changed

### Requirement: ONB-06 Retención e informe de altas pendientes
Gestcopy SHALL keep a tenant left in `pending_billing` after an abandoned checkout, with its slug reserved, for a retention period of 30 days by default, and SHALL report in the job response the count of tenants past that period. Nothing MUST delete, deactivate or rename a tenant automatically; any removal is a manual, authorized decision.

#### Scenario: Alta pendiente dentro de la retención
- **WHEN** a tenant has been `pending_billing` for less than the retention period
- **THEN** it is not counted and the tenant is unchanged

#### Scenario: Alta pendiente antigua
- **WHEN** a tenant has been `pending_billing` for longer than the retention period
- **THEN** it is counted in the report and the tenant is unchanged
