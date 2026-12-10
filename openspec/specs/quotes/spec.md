# quotes Specification

## Purpose

Presupuestos de Gestcopy: acceso por feature, creación idempotente, versiones con PDF oficial inmutable, transiciones controladas y conversión idempotente a pedido.

## Requirements

### Requirement: QUO-01 Acceso por feature y rol operativo
Gestcopy SHALL allow the quotes module only to members with an operative role in a tenant that has the `quotes` feature enabled. The API MUST answer 401 without session, 404 when the feature is off and 403 when the role is not operative.

#### Scenario: Feature apagada
- **WHEN** the tenant does not have the quotes feature
- **THEN** the API answers 404

#### Scenario: Rol viewer
- **WHEN** a viewer calls a quotes endpoint with the feature on
- **THEN** the API answers 403

### Requirement: QUO-02 Creación de borrador idempotente
Gestcopy SHALL create a quote draft idempotently, so that repeating the same creation request returns the original operation even after later edits or transitions, and SHALL recover an interrupted creation without leaving orphan data.

#### Scenario: Reintento
- **WHEN** the same creation request is repeated
- **THEN** the original quote is returned and no duplicate is created

#### Scenario: Creación interrumpida
- **WHEN** a creation was interrupted before finishing
- **THEN** the recovery path completes it for the same client

### Requirement: QUO-03 Totales derivados en servidor
Gestcopy SHALL derive quote totals on the server from rounded line amounts, and SHALL NOT accept totals sent by the client. Commercial invariants MUST hold at the database level for every version.

#### Scenario: Totales del cliente
- **WHEN** a client sends its own totals
- **THEN** the stored totals are those derived from the lines

#### Scenario: Invariante violado
- **WHEN** a write breaks a commercial invariant
- **THEN** the database rejects it

### Requirement: QUO-04 Versiones con PDF oficial inmutable
Gestcopy SHALL store a quote version with an official PDF document that cannot be modified or deleted once the version is prepared or sent. An attempt MUST fail with `official_pdf_protected`.

#### Scenario: Borrar PDF oficial
- **WHEN** someone deletes the official PDF of a sent version
- **THEN** the database fails with official_pdf_protected

#### Scenario: Nueva versión
- **WHEN** a sent quote needs changes
- **THEN** a new version is created and the sent one is preserved

### Requirement: QUO-05 Transiciones solo por RPC
Gestcopy SHALL change a quote's commercial status only through `transition_quote_v1` with the expected row version: send from a prepared version, then accept or reject a sent version. A repeated transition MUST replay its result, and a stale version MUST be refused.

#### Scenario: Aceptar sin enviar
- **WHEN** a quote that was not sent is accepted
- **THEN** the RPC refuses the invalid state

#### Scenario: Repetición
- **WHEN** the same accept request is repeated
- **THEN** the earlier result is replayed

### Requirement: QUO-06 Conversión a pedido solo desde aceptado
Gestcopy SHALL convert a quote into an order only when it is accepted with a sent accepted version, using the tenant's single initial order status. Repeating the conversion MUST return the same order as a replay and never create a second one.

#### Scenario: Presupuesto no aceptado
- **WHEN** a quote that is not accepted is converted
- **THEN** the RPC answers invalid_state

#### Scenario: Reintento
- **WHEN** an accepted quote already converted is converted again
- **THEN** the same order is returned as a replay

### Requirement: QUO-07 Partidas en la hoja impresa
Gestcopy SHALL print on the quote print sheet the current saved version of the quote: its header, every line with concept, unit, quantity, unit price, discount, tax rate, amount and description in position order, and the subtotal, tax breakdown, tax total and total stored for that version, without recalculating them. All of it MUST come from that single version, and a draft MUST be identified as such.

#### Scenario: Borrador guardado
- **GIVEN** a quote whose current version is a saved draft with two lines
- **WHEN** a member opens its print sheet
- **THEN** both lines appear in position order with their amounts, and the sheet states that it is a draft and shows its version number

#### Scenario: Versión preparada
- **GIVEN** a quote whose current version is prepared
- **WHEN** a member opens its print sheet
- **THEN** title, description, conditions, dates, client data, lines and totals are those of that version, with the client data frozen when it was prepared, and the sheet is not marked as a draft

#### Scenario: Revisión en borrador sobre una versión enviada
- **GIVEN** a quote with a sent version 1 and a new draft version 2 as current version
- **WHEN** a member opens its print sheet
- **THEN** only the lines, totals and header of version 2 appear, marked as a draft, and no line of version 1 is printed

#### Scenario: Totales del servidor
- **GIVEN** a current version with stored subtotal 1020.66, one tax rate of 21 with base 1020.66 and amount 214.34, tax total 214.34 and total 1235.00
- **WHEN** a member opens its print sheet
- **THEN** the sheet shows `1.020,66`, the 21 % base and amount, `214,34` and `1.235,00` exactly as stored

#### Scenario: Borrador sin partidas
- **GIVEN** a quote whose current version is a draft without lines
- **WHEN** a member opens its print sheet
- **THEN** the sheet states that there are no lines and shows the totals stored for that version

#### Scenario: Presupuesto de otro tenant
- **GIVEN** a quote that belongs to another tenant
- **WHEN** a member requests its print sheet
- **THEN** the page answers not found and no version or line of that quote is read

#### Scenario: Guardado simultáneo del borrador
- **GIVEN** a draft that is saved again, with different client data, lines and totals, while a member opens its print sheet
- **WHEN** the sheet is produced
- **THEN** its header, client data, lines and totals all belong to the same save, either the previous one or the new one, never a mix of both

#### Scenario: Versión con 500 partidas
- **GIVEN** a current version with 500 lines
- **WHEN** a member opens its print sheet
- **THEN** the 500 lines appear in position order, and a reading that returns fewer lines than the version holds is treated as a failed reading

#### Scenario: Lectura de partidas fallida
- **GIVEN** a quote whose current version or lines cannot be read completely
- **WHEN** a member opens its print sheet
- **THEN** no part of the document is rendered, printing is neither started automatically nor offered, and the page lets the member retry loading

#### Scenario: PDF oficial independiente
- **WHEN** a member opens the print sheet of a prepared version
- **THEN** the official PDF of that version is neither generated nor modified

### Requirement: QUO-08 Separación de partidas
Gestcopy SHALL separate consecutive quote lines, on the print sheet and on the official PDF, with a divider placed after the complete line, including its description, so that every description sits above the divider that closes its own line. An official PDF that has already been generated MUST NOT be rendered again or change.

#### Scenario: Partida con descripción en el PDF
- **GIVEN** a prepared version whose first line has a description and whose second line has none
- **WHEN** its official PDF is generated
- **THEN** the divider of the first line is drawn below the last text line of its description and above the second line

#### Scenario: Partida con descripción en la hoja impresa
- **GIVEN** a current version whose first line has a description
- **WHEN** a member opens its print sheet
- **THEN** the description is inside the first line, before its divider, and the second line starts after that divider

#### Scenario: Partida sin descripción
- **GIVEN** a line without description
- **WHEN** the PDF or the print sheet is produced
- **THEN** its divider is placed right after the line row

#### Scenario: Descripción que continúa en otra página
- **GIVEN** a prepared version with a line whose description does not fit on the current page
- **WHEN** its official PDF is generated
- **THEN** no text of the description is lost and the divider of that line is drawn after the end of its description

#### Scenario: PDF ya emitido
- **GIVEN** a version whose official PDF was generated before this change
- **WHEN** a member opens or downloads it again
- **THEN** the same stored file is served and nothing is rendered again

### Requirement: QUO-09 Pie de presupuestos alineado a la izquierda o centrado
Gestcopy SHALL let the members who manage the organization identity align each paragraph of the quote footer left or centered, left being the default, and SHALL keep a centered paragraph through editing, sanitizing, storage and rendering. The footer MUST NOT store any other alignment, size or color, its limits of 400 characters and 4 lines MUST NOT change, and other rich text fields MUST keep their own formats.

#### Scenario: Centrar un párrafo
- **GIVEN** an owner editing the quote footer in the organization settings
- **WHEN** the owner centers the second paragraph and saves
- **THEN** reopening the settings shows the second paragraph centered and the others aligned left

#### Scenario: Volver a la izquierda
- **GIVEN** a footer whose second paragraph was saved centered
- **WHEN** a member who manages the organization identity sets it back to left and saves
- **THEN** the stored footer has no alignment attribute on that paragraph and every document shows it aligned left

#### Scenario: Permisos del servidor
- **GIVEN** a request that saves a footer with a centered paragraph
- **WHEN** it is sent by an owner or an admin of the tenant
- **THEN** it is stored with the centered paragraph, and the same request sent by a manager or a staff member is refused by the server and stores nothing

#### Scenario: Solo izquierda y centrada
- **WHEN** a member who manages the organization identity opens the alignment menu of the quote footer
- **THEN** it offers only left and centered, and no size or color control is shown

#### Scenario: Pie guardado antes del cambio
- **GIVEN** a footer saved before this change
- **WHEN** the settings or a document show it
- **THEN** every paragraph is aligned left and its text is unchanged

#### Scenario: PDF de un presupuesto preparado después
- **GIVEN** a footer whose second paragraph is centered and longer than one printed line
- **WHEN** a new version is prepared and its official PDF is generated
- **THEN** every printed line of the second paragraph is centered, the other lines are aligned left, and the number of lines and pages is the same as with the footer aligned left

#### Scenario: Snapshot de un presupuesto ya preparado
- **GIVEN** a version prepared while the footer was aligned left
- **WHEN** the footer is later centered and the PDF of that version is generated or opened
- **THEN** that PDF keeps the footer aligned left

#### Scenario: Saneado de valores no permitidos
- **GIVEN** a save request whose footer contains right or justified alignment, text sizes, colors, inline styles, classes or event attributes
- **WHEN** the footer is saved
- **THEN** only the centered alignment tokens and the basic formats are stored, and every other attribute is discarded

#### Scenario: Valor de alineación manipulado
- **GIVEN** a save request with an alignment attribute whose value is not exactly `center`
- **WHEN** the footer is saved
- **THEN** the paragraph is stored aligned left and the value is not stored

#### Scenario: Límites sin cambios
- **GIVEN** a footer with five non-empty lines, one of them centered
- **WHEN** it is saved
- **THEN** it is rejected as it would be without alignment, and the character count of a centered footer equals that of the same text aligned left

#### Scenario: Otros editores enriquecidos
- **WHEN** a member edits order instructions, order notes or the description of a quote
- **THEN** each editor offers exactly the formats it offered before, and their stored values keep their previous sanitizing
