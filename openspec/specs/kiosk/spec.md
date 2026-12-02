# kiosk Specification

## Purpose

Kiosk público de Gestcopy: formulario de pedido sin sesión por canal de entrada opt-in, con petición firmada, admisión limitada, permiso de un solo uso y alta idempotente del pedido.

## Requirements

### Requirement: KIO-01 Opt-in por canal de entrada
Gestcopy SHALL make Kiosk available only to a tenant with exactly one active entry channel with code `kiosk`. A tenant without it MUST answer not found before listing services, creating a rate window or issuing a permit.

#### Scenario: Sin canal
- **WHEN** a tenant has no active kiosk channel
- **THEN** the public route answers not found and creates no permit

#### Scenario: Canal activo
- **WHEN** a tenant has one active kiosk channel
- **THEN** the form is available

### Requirement: KIO-02 Petición firmada con secreto propio
Gestcopy SHALL sign kiosk requests with HMAC using a secret independent of the service role key, stored in Vault and in a server-only variable. If both secrets differ or one is missing, Kiosk MUST fail closed.

#### Scenario: Firma inválida
- **WHEN** a request carries an invalid signature
- **THEN** the RPC rejects it

#### Scenario: Secretos distintos
- **WHEN** Vault and Vercel hold different secrets
- **THEN** Kiosk fails closed

### Requirement: KIO-03 Frontera de confianza de la petición
Gestcopy SHALL trust the forwarded client address only when running on Vercel, MUST require strict equality between `Host` and `X-Forwarded-Host`, and MUST fail closed in production outside Vercel. Request bodies MUST NOT exceed 16 KiB.

#### Scenario: Host distinto
- **WHEN** Host and X-Forwarded-Host differ
- **THEN** the request is refused

#### Scenario: Cuerpo grande
- **WHEN** the body exceeds 16 KiB
- **THEN** the request is refused

### Requirement: KIO-04 Admisión limitada y permiso de un solo uso
Gestcopy SHALL admit kiosk submissions through a distributed database rate limit and a single-use permit bound to the client key and purpose. A consumed or expired permit MUST be refused.

#### Scenario: Permiso reutilizado
- **WHEN** a consumed permit is used again
- **THEN** the RPC refuses it

#### Scenario: Límite superado
- **WHEN** a client exceeds the admission limit
- **THEN** the request is refused

### Requirement: KIO-05 Validación del pedido público
Gestcopy SHALL accept a kiosk order only with a title up to 80 characters, a service, a contact name up to 120 characters, and an email or a phone. Descriptions MUST be up to 4,000 plain characters and 200,000 HTML characters.

#### Scenario: Sin contacto
- **WHEN** an order has neither email nor phone
- **THEN** the RPC answers invalid_request

#### Scenario: Descripción larga
- **WHEN** the plain description exceeds 4000 characters
- **THEN** the RPC answers invalid_request

### Requirement: KIO-06 Alta idempotente por envío
Gestcopy SHALL create at most one order per submission id: repeating a submission with the same payload fingerprint MUST return the original order, and a different payload with the same id MUST be refused.

#### Scenario: Reenvío
- **WHEN** the same submission is sent twice
- **THEN** one order exists and the original is returned

#### Scenario: Payload distinto
- **WHEN** another payload reuses the submission id
- **THEN** the RPC refuses it
