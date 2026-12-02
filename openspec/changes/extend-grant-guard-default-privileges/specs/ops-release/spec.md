## MODIFIED Requirements

### Requirement: OPS-02 Escaneo de SQL peligroso con excepciones visibles
Gestcopy SHALL scan new migrations for destructive DDL, data deletion, disabled RLS or triggers, grants to anon or PUBLIC including default privileges and REFERENCES, TRIGGER or MAINTAIN, and SECURITY DEFINER without search_path. A finding MAY be waived only by an in-file comment with a reason of at least 10 characters, except the search_path rule, which MUST NOT be waived.

#### Scenario: Hallazgo con excepción motivada
- **WHEN** a migration contains a waivable finding with a valid `release-gate: allow` comment
- **THEN** the guard passes and still reports the waiver

#### Scenario: Excepción sin motivo
- **WHEN** a waiver has no reason of at least 10 characters
- **THEN** the guard rejects the migration

#### Scenario: Privilegios por defecto para anon
- **WHEN** a migration runs `ALTER DEFAULT PRIVILEGES` granting any privilege to `anon` or `PUBLIC`
- **THEN** the guard reports a public-grant finding and rejects the migration without a valid waiver
