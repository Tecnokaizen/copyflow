## ADDED Requirements

### Requirement: SCY-09 Guardas con resultado utilizado en cada método
Gestcopy SHALL verify in CI that every exported HTTP method of a route under `app/api` calls its guard and uses the guard result before reading or writing data. A method that ignores the result or skips the guard MUST fail the release gate unless the route is a justified public exception.

#### Scenario: Guarda sin usar su resultado
- **WHEN** a handler calls the guard but continues without checking its result
- **THEN** the behavior test fails and names the route and method

#### Scenario: Método sin guarda
- **WHEN** a route guards `GET` but exports an unguarded `POST`
- **THEN** the behavior test fails and names the method
