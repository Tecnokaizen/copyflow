## ADDED Requirements

### Requirement: ONB-05 Caducidad de intentos de checkout abandonados
Gestcopy SHALL mark as `expired`, through a scheduled job protected by a secret, every checkout attempt in `creating` or `open` whose `expires_at` plus the existing grace has passed, in both Stripe modes, without requiring the tenant to start another checkout. The job MUST NOT call Stripe and MUST NOT touch attempts in other statuses.

#### Scenario: Intento abandonado
- **WHEN** the job runs and an `open` attempt is past its expiry plus grace
- **THEN** the attempt becomes `expired` and other attempts are unchanged

#### Scenario: Llamada sin secreto
- **WHEN** the job route is called without the valid secret
- **THEN** the request is rejected and no attempt is changed

### Requirement: ONB-06 Informe de altas pendientes
Gestcopy SHALL report, in the response of the same job, the count of tenants in `pending_billing` older than a configured threshold, and MUST NOT delete, deactivate or rename any tenant as part of that report.

#### Scenario: Alta pendiente antigua
- **WHEN** a tenant has been `pending_billing` for longer than the threshold
- **THEN** it is counted in the report and the tenant is unchanged
