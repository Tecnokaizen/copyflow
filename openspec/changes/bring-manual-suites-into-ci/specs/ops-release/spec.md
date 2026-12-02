## MODIFIED Requirements

### Requirement: OPS-05 Cobertura de suites de base de datos
Gestcopy SHALL run every SQL or shell suite under `supabase/tests` in a workflow or list it in `MANUAL_SUITES.md` with a reason, an owner and a review date. A suite MUST NOT appear in both, manual entries MUST point to existing suites, and a manual suite MUST NOT count as verification in the evidence matrix.

#### Scenario: Suite huérfana
- **WHEN** a suite is neither run in CI nor listed as manual
- **THEN** the coverage test fails and names it

#### Scenario: Suite manual sin responsable
- **WHEN** a manual entry has no owner or review date
- **THEN** the coverage test fails and names the entry
