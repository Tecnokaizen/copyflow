# orders-collaboration Specification

## Purpose

Colaboración sobre los pedidos de Gestcopy: post-its con historial sin texto, secuencia de trabajo de 1 a 10 pasos y cierre automático del pedido, todo detrás de features de plan nacidas apagadas.

## Requirements

### Requirement: COL-01 Features nacidas apagadas
Gestcopy SHALL expose post-its and work sequence only to tenants that have the features `order_sticky_notes` and `order_work_sequence`, which no plan includes by default. Without the feature every RPC MUST answer not_found and reads MUST return no rows.

#### Scenario: Sin feature
- **WHEN** a tenant without the feature calls a notes RPC
- **THEN** the RPC answers not_found

#### Scenario: Con feature
- **WHEN** a tenant with the feature lists notes
- **THEN** its members read the rows

### Requirement: COL-02 Escritura solo por RPC con marcador transaccional
Gestcopy SHALL grant authenticated roles only SELECT on notes and work steps and MUST reject direct writes: row triggers require a transaction-local marker that only the SECURITY DEFINER RPCs set.

#### Scenario: Escritura directa
- **WHEN** an authenticated session inserts a note directly
- **THEN** the trigger rejects it

#### Scenario: Escritura por RPC
- **WHEN** a member creates a note through the RPC
- **THEN** the note is stored

### Requirement: COL-03 Post-its con versiones y eventos sin texto
Gestcopy SHALL store each post-it version and keep an append-only event history without text. Editing MUST require the note's row version, and activity entries for notes MUST NOT contain the note text or reasons.

#### Scenario: Edición obsoleta
- **WHEN** an edit uses a stale note row version
- **THEN** the RPC refuses it

#### Scenario: Actividad sin texto
- **WHEN** a note is edited
- **THEN** the activity entry has no note text

### Requirement: COL-04 Límite de post-its y bloqueo por pedido
Gestcopy SHALL limit an order to 200 post-its, serialize creation with a per-order advisory lock, and MUST NOT change the order row version when a note changes, except when converting the legacy notes.

#### Scenario: Pedido lleno
- **WHEN** an order already has 200 notes
- **THEN** the next creation is refused

#### Scenario: Versión intacta
- **WHEN** a note is pinned
- **THEN** the order row version does not change

### Requirement: COL-05 Secuencia de trabajo de 1 a 10 pasos
Gestcopy SHALL allow an order an optional ordered work sequence of 1 to 10 steps with a single current step. A done step MUST NOT be removed or change stage or person, marking a step MUST need an eligible assigned person, and marking MUST be idempotent.

#### Scenario: Paso hecho
- **WHEN** a done step is removed
- **THEN** the RPC fails with step_done

#### Scenario: Sin responsable
- **WHEN** a step without an assigned person is marked
- **THEN** the RPC fails with step_unassigned

### Requirement: COL-06 Cierre automático al completar la secuencia
Gestcopy SHALL move an order to the tenant's single active ready status when the last pending step is marked done, and MUST keep the status when none or several ready statuses exist, when the order is already ready, closed or cancelled, or when a step is later undone.

#### Scenario: Último paso
- **WHEN** the last pending step is marked done and one active ready status exists
- **THEN** the order moves to that status in the same transaction

#### Scenario: Deshacer paso
- **WHEN** a step is undone after the order became ready
- **THEN** the status is kept and the RPC warns order_stays_ready
