## ADDED Requirements

### Requirement: ORD-09 Búsqueda global de pedidos
Gestcopy SHALL let an active member allowed to read orders search all orders of the tenant, active and archived, by reference, title, client name, company or contact, client phone and client email, including clients that were deactivated, and SHALL return for each result its reference, title, client name, status, store, due date and whether it is archived. Phone matching MUST ignore spaces, dashes, dots, brackets and a leading plus sign, and typed text MUST be treated as literal text.

#### Scenario: Teléfono con separadores
- **GIVEN** an order whose client phone is stored as `600 12 34 56`
- **WHEN** a member searches for `600-123-456`
- **THEN** the order is returned with its reference, title, client name, status, store and due date

#### Scenario: Pedido archivado
- **GIVEN** an archived order titled `Cartelería feria`
- **WHEN** a member searches for `feria`
- **THEN** the order is returned marked as archived

#### Scenario: Email parcial
- **WHEN** a member searches for part of a client email
- **THEN** the orders of that client are returned

#### Scenario: Cliente dado de baja
- **GIVEN** an order of a client that is no longer active
- **WHEN** a member searches for the name of that client
- **THEN** the order is returned

#### Scenario: Caracteres especiales
- **WHEN** a member searches for text containing `%`, `*`, `(`, `)`, `,` or `\`
- **THEN** the text is matched literally, the search does not fail and no unrelated order is returned

### Requirement: ORD-10 Prioridad del número de pedido
Gestcopy SHALL read the orders whose reference equals the query, ignoring letter case, and, when the query is only digits, the orders whose reference number equals it ignoring leading zeros, in a read of their own before the general search, and SHALL list them first, the equal reference before the equal number. Those orders MUST be returned even when other matches exceed the result limit and MUST NOT appear twice.

#### Scenario: Referencia exacta
- **GIVEN** an order `SUR4-0217` and other orders whose title contains `0217`
- **WHEN** a member searches for `sur4-0217`
- **THEN** `SUR4-0217` is the first result

#### Scenario: Solo el número
- **WHEN** a member searches for `217`
- **THEN** `SUR4-0217` is listed before orders that only match by title or client

#### Scenario: Exacta con muchas coincidencias
- **GIVEN** more than 20 orders whose title contains the query and one order whose reference equals it
- **WHEN** a member searches
- **THEN** the order with the equal reference is the first of the returned results

#### Scenario: Sin duplicados
- **GIVEN** an order that matches both the priority read and the general search
- **WHEN** a member searches
- **THEN** the order appears once in the results

### Requirement: ORD-11 Aislamiento de la búsqueda
Gestcopy SHALL take the tenant of a search from the server session, never from the request, SHALL add that tenant to every read and SHALL run the reads with the caller's credentials under row level security. A search MUST NOT return orders or clients of another tenant, including when the user is an active member of several tenants, MUST NOT return client phone or email, MUST answer 401 without session and 403 without an active membership, and MUST NOT use a service role.

#### Scenario: Referencia de otro tenant
- **GIVEN** an order `DEMO-0001` that exists only in another tenant
- **WHEN** a member searches for `DEMO-0001`
- **THEN** no result is returned

#### Scenario: Tenant en la petición
- **WHEN** a request adds a tenant identifier of another tenant to the search
- **THEN** the parameter is ignored and only orders of the session tenant can be returned

#### Scenario: Teléfono de un cliente ajeno
- **GIVEN** a phone number that belongs only to a client of another tenant
- **WHEN** a member searches for it
- **THEN** no result is returned

#### Scenario: Miembro de dos tenants
- **GIVEN** a user who is an active member of tenants A and B and whose session tenant is A
- **WHEN** the user searches for a reference or phone that exists only in B
- **THEN** no result is returned

#### Scenario: Sin sesión o sin membresía
- **WHEN** a request without session, or from a user whose membership is inactive, calls the search
- **THEN** it is answered with 401 or 403 respectively and no order data

#### Scenario: Datos de contacto
- **WHEN** a search matches an order by client phone or email
- **THEN** the result contains the client name but neither the phone nor the email

### Requirement: ORD-12 Búsqueda acotada
Gestcopy SHALL answer a search only for a query of 2 to 80 characters after trimming, SHALL return at most 20 orders per request without pagination, SHALL set a flag that is true exactly when more than 20 orders match, and MUST reject a shorter query with HTTP 400. The interface SHALL wait for a pause in typing before searching and SHALL discard the answer of a superseded query.

#### Scenario: Consulta corta
- **WHEN** the search is called with a one-character query
- **THEN** it is rejected with HTTP 400 and no query reaches the database

#### Scenario: Muchas coincidencias
- **GIVEN** 30 orders that match the query
- **WHEN** a member searches
- **THEN** 20 orders are returned and the answer states that there are more

#### Scenario: Justo veinte coincidencias
- **GIVEN** exactly 20 orders that match the query
- **WHEN** a member searches
- **THEN** 20 orders are returned and the answer states that there are no more

#### Scenario: Consulta larga
- **WHEN** the query has more than 80 characters
- **THEN** only the first 80 characters are searched

#### Scenario: Escritura rápida
- **WHEN** a member types several characters in quick succession
- **THEN** only the last query is shown and earlier answers are discarded

### Requirement: ORD-13 Acceso desde todas las pantallas internas
Gestcopy SHALL show a search button in the shared header of every internal screen to members allowed to read orders, SHALL open the search in a dialog without leaving the current screen, SHALL also open it with Ctrl+K or Cmd+K, and SHALL navigate to the existing order page when a result is selected. The button and the shortcut MUST NOT exist for users without that permission.

#### Scenario: Atajo desde otra pantalla
- **GIVEN** a member on the Clients screen
- **WHEN** the member presses Ctrl+K or Cmd+K
- **THEN** the search dialog opens and the address of the page does not change

#### Scenario: Selección de un resultado
- **WHEN** a member selects a result
- **THEN** the dialog closes and the order page `/orders/{id}` of that order opens

#### Scenario: Cerrar sin elegir
- **WHEN** a member presses Escape in the dialog
- **THEN** the dialog closes and focus returns to the element that opened it

#### Scenario: Sin permiso
- **GIVEN** a user who is not allowed to read orders
- **WHEN** the user presses Ctrl+K or Cmd+K
- **THEN** no dialog opens and the header shows no search button

### Requirement: ORD-14 Estados y accesibilidad de la búsqueda
Gestcopy SHALL show distinct loading, error with retry and no-results states in the search dialog, SHALL make every result reachable and selectable with the keyboard alone, SHALL announce the number of results to assistive technology, and SHALL fit the dialog to screens 360 pixels wide without horizontal scrolling.

#### Scenario: Carga
- **WHEN** a search is in progress
- **THEN** the dialog shows a loading state that is not the no-results state

#### Scenario: Error del servidor
- **WHEN** the search request fails
- **THEN** the dialog shows an error message with a retry action and keeps the typed query

#### Scenario: Sin resultados
- **WHEN** a search returns no orders
- **THEN** the dialog states that no order matches the query

#### Scenario: Teclado
- **WHEN** a member moves through the results with the arrow keys and presses Enter
- **THEN** the highlighted order opens

#### Scenario: Pantalla de móvil
- **GIVEN** a screen 360 pixels wide
- **WHEN** the dialog shows results
- **THEN** it fits the width and every result stays readable and selectable
