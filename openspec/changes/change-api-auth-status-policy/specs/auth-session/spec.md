## MODIFIED Requirements

### Requirement: AUTH-01 401, 403 y 503 distintos
Gestcopy SHALL answer HTTP 401 when the session is missing or expired, 403 when the user is authenticated without permission, 404 when answering 403 would reveal that a resource exists, and 503 when Auth or the membership query is temporarily unavailable. An unknown Auth failure MUST NOT be treated as an expired session.

#### Scenario: Sesión caducada
- **WHEN** a route using the access guard receives a request without valid session
- **THEN** it answers 401 and does not grant access

#### Scenario: Auth no disponible
- **WHEN** Auth is unreachable
- **THEN** it answers 503 instead of a permission denial

#### Scenario: Membresía inactiva
- **WHEN** the user's membership is inactive
- **THEN** it answers 403 and a second refresh does not restore access

#### Scenario: Recurso que no debe revelarse
- **WHEN** an authenticated user requests a resource of another tenant or a disabled feature whose existence must be protected
- **THEN** it answers 404

## ADDED Requirements

### Requirement: AUTH-07 Política uniforme en las rutas de API
Gestcopy SHALL apply the status policy of AUTH-01 to every API route that requires a session, through a single shared guard. A CI test MUST fail when a route under `app/api` that requires a session does not use that guard and is not a justified exception.

#### Scenario: Ruta sin guarda común
- **WHEN** a route requires a session but resolves the user without the shared guard
- **THEN** the CI test fails and names the route

#### Scenario: Ruta pública justificada
- **WHEN** a route is public and listed as an exception with a reason
- **THEN** the CI test accepts it
