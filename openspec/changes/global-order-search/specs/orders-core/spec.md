## ADDED Requirements

### Requirement: ORD-09 Acceso permanente a la búsqueda de pedidos
Gestcopy SHALL show a permanent order-search control in the shared navigation of every authenticated internal screen, open a search dialog from it without leaving the current screen, and open the same dialog with Ctrl+K or Cmd+K unless the focused element already uses that shortcut.

#### Scenario: Apertura desde cualquier pantalla
- **WHEN** a signed-in member activates the search control on any internal screen
- **THEN** the dialog opens over the current screen and the screen is not left

#### Scenario: Atajo de teclado
- **WHEN** a signed-in member presses Ctrl+K or Cmd+K
- **THEN** the dialog opens and the browser's own shortcut is suppressed

#### Scenario: Sin sesión
- **WHEN** a visitor without a session loads a public or login page
- **THEN** no order-search control is rendered

### Requirement: ORD-10 Criterios de búsqueda y orden
Gestcopy SHALL match an order by reference, title, client name, client phone or client email, ignoring case and, for phones, spaces and punctuation, SHALL include active and archived orders the member can read, SHALL rank an exact reference match first, and MUST NOT search with fewer than 2 or more than 80 characters.

#### Scenario: Teléfono con separadores
- **WHEN** a member searches a phone number written with spaces
- **THEN** orders of the client with that number are returned

#### Scenario: Referencia exacta primero
- **WHEN** the text equals one order's reference and also appears in other titles
- **THEN** the order with that reference is listed first

#### Scenario: Pedido archivado
- **WHEN** a member searches a term that only matches an archived order
- **THEN** that order is returned and marked as archived

### Requirement: ORD-11 Resultado y límite de descarga
Gestcopy SHALL return for each result its reference, title, client, status, store and due date, SHALL open the existing order page when a result is selected, and MUST return at most 20 results per request with no way to page through or export the history.

#### Scenario: Selección de un resultado
- **WHEN** a member selects a result
- **THEN** the existing page of that order opens

#### Scenario: Muchas coincidencias
- **WHEN** more than 20 orders match
- **THEN** only the 20 best are returned and the dialog says the search can be refined

### Requirement: ORD-12 Aislamiento por tenant y sin service role
Gestcopy SHALL run the search with the member's own session under the tenant resolved on the server and row-level security, MUST NOT use the service role, and MUST NOT return an order, client or store of another tenant.

#### Scenario: Pedido de otro tenant
- **WHEN** a member of tenant A searches the exact reference or client of an order of tenant B
- **THEN** no result is returned

#### Scenario: Sin sesión
- **WHEN** the search route is called without a valid session
- **THEN** it answers 401 and returns no data

### Requirement: ORD-13 Estados de la interfaz y accesibilidad
Gestcopy SHALL show loading, error and no-results states, MUST keep the dialog operable with the keyboard alone, trap focus while open, close it with Escape returning focus to the control, announce results to assistive technology, and fit narrow screens.

#### Scenario: Sin resultados
- **WHEN** a search matches nothing
- **THEN** the dialog shows a no-results message and the search stays editable

#### Scenario: Fallo del servidor
- **WHEN** the search request fails
- **THEN** the dialog shows an error with a retry action and does not show stale results

#### Scenario: Teclado
- **WHEN** a member navigates with arrow keys and Enter, then presses Escape
- **THEN** a result opens with Enter and Escape closes the dialog returning focus to the control

### Requirement: ORD-14 Consultas acotadas
Gestcopy SHALL wait for the member to pause typing before searching, cancel the request that a newer one supersedes, and answer each search with at most two database queries bounded by the result limit.

#### Scenario: Escritura rápida
- **WHEN** a member types five characters in quick succession
- **THEN** a single request is sent for the final text and earlier ones are cancelled

#### Scenario: Coste por búsqueda
- **WHEN** a search runs
- **THEN** it issues at most two queries and each is limited to the result cap
