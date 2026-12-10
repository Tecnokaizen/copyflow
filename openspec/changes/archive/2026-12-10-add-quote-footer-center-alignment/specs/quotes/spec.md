## ADDED Requirements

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
