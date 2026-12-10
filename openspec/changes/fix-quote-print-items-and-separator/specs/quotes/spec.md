## ADDED Requirements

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
