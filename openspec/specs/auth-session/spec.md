# auth-session Specification

## Purpose

Sesión y acceso de usuario en Gestcopy: cómo se distingue una sesión caducada de una falta de permisos, cómo se confirman correos y se recupera la contraseña, y cómo se restringen los destinos de redirección tras autenticarse.

## Requirements

### Requirement: AUTH-01 401, 403 y 503 distintos
Gestcopy SHALL answer HTTP 401 when the session is missing or expired, 403 when the membership is inactive or absent, and 503 when Auth or the membership query is temporarily unavailable. An unknown Auth failure MUST NOT be treated as an expired session.

#### Scenario: Sesión caducada
- **WHEN** a route using the access guard receives a request without valid session
- **THEN** it answers 401 and does not grant access

#### Scenario: Auth no disponible
- **WHEN** Auth is unreachable
- **THEN** it answers 503 instead of a permission denial

#### Scenario: Membresía inactiva
- **WHEN** the user's membership is inactive
- **THEN** it answers 403 and a second refresh does not restore access

### Requirement: AUTH-02 Respuesta de fallo privada y trazable
Gestcopy SHALL answer an access failure with a JSON body holding the public error, its code and a correlation id, repeated in the `X-Correlation-Id` header, with no-store cache headers. The access log MUST record only route, status, category, correlation id and a validated tenant slug.

#### Scenario: Fallo de acceso
- **WHEN** an access guard fails
- **THEN** the response carries code, correlation_id and private no-store headers

#### Scenario: Registro seguro
- **WHEN** the failure is logged
- **THEN** only the safe fields are recorded and the tenant is omitted until validated

### Requirement: AUTH-03 Destinos tras autenticación solo internos
Gestcopy SHALL follow a post-authentication `next` destination only when it is an internal relative path. It MUST reject absolute URLs, protocol-relative paths, backslashes, scheme handlers and control characters, falling back to `/`.

#### Scenario: Destino externo
- **WHEN** `next` is an absolute or protocol-relative URL
- **THEN** the user is sent to the fallback path

#### Scenario: Destino interno
- **WHEN** `next` is a safe internal path with query
- **THEN** the path and query are preserved

### Requirement: AUTH-04 Confirmación de correo por enlace
Gestcopy SHALL confirm an email link carrying `token_hash` and an allowed type, or a PKCE `code`, by opening a session and continuing to the safe destination. A failed verification MUST lead to the error page, never to the confirmed page, and an unknown type MUST NOT call Supabase.

#### Scenario: Enlace válido
- **WHEN** a link has a valid token hash or code
- **THEN** the session opens and the user continues to the safe destination

#### Scenario: Tipo desconocido
- **WHEN** the type is not allowed
- **THEN** the request is rejected without calling Supabase

### Requirement: AUTH-05 Correo confirmado en otro dispositivo
Gestcopy SHALL show the confirmed page only when Supabase Auth recognised the code and the short-lived, httpOnly cookie limited to that page is present. Otherwise the visitor MUST be sent to login or the error page.

#### Scenario: Otro dispositivo
- **WHEN** Supabase recognises the code but there is no code verifier
- **THEN** the confirmed page opens with a 300-second cookie

#### Scenario: Enlace compartido
- **WHEN** the confirmed page is opened without the cookie
- **THEN** the visitor goes to login

### Requirement: AUTH-06 Recuperación de contraseña por enlace
Gestcopy SHALL open a session from a recovery link only for type `recovery` and send the user to the update-password page before any `next` destination. An expired, used or other-browser link MUST map to a specific reason on the forgot-password page.

#### Scenario: Enlace de recuperación
- **WHEN** a valid recovery link is opened
- **THEN** the user lands on update-password before any next destination

#### Scenario: Enlace caducado
- **WHEN** the link is expired or used
- **THEN** the forgot-password page shows the matching reason
