## ADDED Requirements

### Requirement: BIL-16 Verificación E2E en modo Test
Gestcopy SHALL verify the paid subscription lifecycle end to end in Stripe test mode on Staging with synthetic tenants only. The suite MUST refuse to run against Production or with a live-mode key, and every Stripe object it creates MUST carry a synthetic marker so it can be located and removed.

#### Scenario: Clave Live
- **WHEN** the suite starts with a live-mode Stripe key
- **THEN** it aborts before any network call

#### Scenario: Destino Production
- **WHEN** the configured target is the Production host or database
- **THEN** it aborts before any network call

#### Scenario: Objetos sintéticos
- **WHEN** the suite creates a Stripe customer or subscription
- **THEN** the object carries the synthetic marker in its metadata
