# ops-release Specification

## Purpose

Controles que deciden qué código y qué SQL llegan a Production: guarda de migraciones, aislamiento de CI frente a Production, cobertura de suites de base de datos, cierre de Production fuera de su despliegue y recuperación verificada de copias de base de datos (B1.3).

## Requirements

### Requirement: OPS-01 Migraciones inmutables y ordenadas
Gestcopy SHALL accept in a pull request only added files under `supabase/migrations`, named with a 14-digit version and sorting after every existing migration. Modifying, deleting or renaming an applied migration MUST fail the Release gate.

#### Scenario: Migración aplicada modificada
- **WHEN** a pull request modifies, deletes or renames an existing migration file
- **THEN** the migration guard fails and names the file

#### Scenario: Migración fuera de orden
- **WHEN** a new migration sorts before an existing one or has an invalid name
- **THEN** the migration guard fails

### Requirement: OPS-02 Escaneo de SQL peligroso con excepciones visibles
Gestcopy SHALL scan new migrations for destructive DDL, data deletion, disabled RLS or triggers, grants to anon or PUBLIC, and SECURITY DEFINER without search_path. A finding MAY be waived only by an in-file comment with a reason of at least 10 characters, except the search_path rule, which MUST NOT be waived.

#### Scenario: Hallazgo con excepción motivada
- **WHEN** a migration contains a waivable finding with a valid `release-gate: allow` comment
- **THEN** the guard passes and still reports the waiver

#### Scenario: Excepción sin motivo
- **WHEN** a waiver has no reason of at least 10 characters
- **THEN** the guard rejects the migration

### Requirement: OPS-03 CI sin acceso a Production
Gestcopy SHALL keep every workflow read-only, free of secrets, without `pull_request_target`, without deploy or remote-migration commands and with database URLs on localhost. The single exception SHALL be the manual Staging E2E workflow on `workflow_dispatch` and the `staging` environment, reading only two named secrets.

#### Scenario: Workflow con secreto
- **WHEN** a workflow other than Staging E2E references a secret or a write permission
- **THEN** the production-safety test fails and names the workflow

### Requirement: OPS-04 Repositorio sin referencias ni credenciales de Production
Gestcopy SHALL NOT commit environment files other than the placeholder example, Supabase project references outside `docs/`, or strings that look like live credentials. Symlinks tracked in the repository MUST be exactly the authorized OpenSpec skill links.

#### Scenario: Referencia de proyecto fuera de docs
- **WHEN** a tracked file outside `docs/` contains a protected Supabase project ref
- **THEN** the production-safety test fails

### Requirement: OPS-05 Cobertura de suites de base de datos
Gestcopy SHALL run every SQL or shell suite under `supabase/tests` in a workflow or list it in `MANUAL_SUITES.md` with a reason. A suite MUST NOT appear in both, and manual entries MUST point to existing suites.

#### Scenario: Suite huérfana
- **WHEN** a suite is neither run in CI nor listed as manual
- **THEN** the coverage test fails and names it

### Requirement: OPS-06 Cierre de Production fuera de su despliegue
Gestcopy SHALL refuse to start `next dev`, `next build` or `next start` when the Supabase URL points to the Production project, unless the deployment is Vercel Production or the override variable is exactly `1`. The project ref MUST be compared by SHA-256 and never printed.

#### Scenario: Estación de trabajo contra Production
- **WHEN** the Supabase URL is Production and the environment is neither Vercel Production nor overridden
- **THEN** startup fails with a Production database guard error

### Requirement: OPS-07 Recuperación de copia de base de datos verificada
Gestcopy SHALL prove in CI that an encrypted logical dump made by the backup runner restores into an empty isolated target reproducing every application schema, and SHALL reject a recovery set that omits a private schema before changing the target. The runner MUST copy to the backup bucket and never sync or delete.

#### Scenario: Restauración aislada
- **WHEN** the recovery drill restores the runner's dump into the empty target
- **THEN** the fingerprints of source and target match in every application schema

#### Scenario: Conjunto sin esquema privado
- **WHEN** the recovery set lacks a private schema
- **THEN** the restore is rejected and the target is unchanged
