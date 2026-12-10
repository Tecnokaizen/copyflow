## ADDED Requirements

### Requirement: OPS-08 Restauración trimestral aislada
Gestcopy SHALL restore the latest verified Production backup into a temporary isolated environment every quarter, compare schemas, migrations and row counts with the manifest, record the result and destroy the environment. The target MUST NOT be Production or Staging, and each drill MUST have the owner's express authorization.

#### Scenario: Simulacro correcto
- **WHEN** a drill restores a verified backup and every comparison matches the manifest
- **THEN** the result is recorded with date, backup batch and checks, and the environment is destroyed

#### Scenario: Destino prohibido
- **WHEN** a drill targets Production or Staging
- **THEN** the runbook forbids it and the drill does not start
