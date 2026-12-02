# files-storage Specification

## Purpose

Archivos de pedido y presupuesto de Gestcopy en Cloudflare R2: subida en tres pasos con capacidad firmada, límites por archivo y cuota del plan, y borrado recuperable con cola y limpieza diaria.

## Requirements

### Requirement: FIL-01 Subida en tres pasos con capacidad firmada
Gestcopy SHALL create a file as `pending` through a controlled RPC, upload the blob to R2 with a presigned PUT, and mark it `ready` through a second RPC. Each mutating RPC MUST verify an HMAC capability bound to purpose, user, tenant, order and file that expires after 120 seconds.

#### Scenario: Capacidad caducada
- **WHEN** a mutating RPC receives a capability older than 120 seconds
- **THEN** the RPC rejects the call

#### Scenario: Subida completa
- **WHEN** the blob is uploaded and the size matches
- **THEN** the file becomes ready

### Requirement: FIL-02 Comprobación de tamaño antes de completar
Gestcopy SHALL check the object in R2 with a HEAD request before completing an upload. A missing object or a size different from the declared size MUST fail the completion and leave the file pending.

#### Scenario: Objeto ausente
- **WHEN** the object does not exist in R2
- **THEN** completion fails as missing

#### Scenario: Tamaño distinto
- **WHEN** the stored size differs from the declared size
- **THEN** completion fails as mismatch

### Requirement: FIL-03 Tipos permitidos y tamaño máximo
Gestcopy SHALL accept only files with an allowed extension and at most 100 MiB, and MAY apply a lower per-tenant maximum. A blocked extension, an oversized file or a size above the tenant maximum MUST be rejected with `file_too_large` or a validation error.

#### Scenario: Extensión bloqueada
- **WHEN** a file has a blocked extension such as exe
- **THEN** the upload is rejected

#### Scenario: Archivo demasiado grande
- **WHEN** the declared size exceeds the effective maximum
- **THEN** the RPC fails with file_too_large

### Requirement: FIL-04 Cuota de almacenamiento atómica cuando está configurada
Gestcopy SHALL reject a new upload with `storage_quota_exceeded` when the tenant's usage plus the new file exceeds the quota resolved from the plan feature `storage_bytes`, serializing quota checks per tenant so concurrent uploads cannot exceed it.

#### Scenario: Cuota superada
- **WHEN** usage plus the new file exceeds a configured quota
- **THEN** the RPC fails with storage_quota_exceeded

#### Scenario: Subidas concurrentes
- **WHEN** two uploads race for the last bytes of the quota
- **THEN** only the uploads that fit are accepted

### Requirement: FIL-05 Borrado primero en base de datos, después en R2
Gestcopy SHALL delete a file by reserving the deletion in PostgreSQL, hiding the file and enqueueing a task in the same transaction, and only afterwards deleting the R2 object with a leased worker. No signed URL MUST be issued once the reservation commits.

#### Scenario: Reserva
- **WHEN** a user deletes a file
- **THEN** the file is hidden and a deletion task is queued in the same transaction

#### Scenario: Fallo de R2
- **WHEN** the R2 deletion fails
- **THEN** the task is retried with backoff up to its maximum attempts

### Requirement: FIL-06 Limpieza diaria protegida
Gestcopy SHALL run the storage cleanup from a scheduled route that accepts only a bearer token equal to `CRON_SECRET`, compared in constant time, and SHALL reject a secret shorter than 32 characters. The route MUST process queued deletions and expired pending uploads.

#### Scenario: Token incorrecto
- **WHEN** the cleanup route receives a wrong bearer token
- **THEN** it refuses the request

#### Scenario: Ejecución programada
- **WHEN** the daily schedule fires with a valid token
- **THEN** queued deletions and expired uploads are processed
