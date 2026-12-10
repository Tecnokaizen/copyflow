## Why

Solo 24 rutas de API usan `requireCurrentAccess` y responden 401 sin sesión; otras 55 usan `getCurrentContext` y no distinguen sesión ausente de acceso denegado. El arquitecto fijó el 02/12/2026 la política: 401 sin autenticación o sesión válida, 403 autenticado sin permisos, 404 cuando proceda proteger la existencia del recurso y 503 ante indisponibilidad temporal. Hay que aplicarla de forma uniforme y vigilarla en CI.

## What Changes

- `AUTH-01` (modificado): añade el 404 para proteger la existencia de un recurso y fija la política para toda ruta de API con sesión.
- `AUTH-07` (nuevo): ninguna ruta de API bajo sesión responde con un código distinto de los cuatro definidos para un fallo de acceso, verificado en CI.
- Migrar las rutas que usan `getCurrentContext` a la guarda común por lotes, sin cambiar sus reglas de negocio, y añadir una prueba de CI que clasifica las rutas.
- Fuera de alcance: rutas públicas (kiosk, webhooks, cron) y cualquier cambio de roles o permisos.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `auth-session`: se modifica `AUTH-01` y se añade `AUTH-07`.

## Impact

- Prioridad P1 · nivel **N1** (decisión del arquitecto, SDD-036) · clase de merge **M-C** por tocar autenticación; cada lote de rutas exige autorización expresa de Ruben, PR por PR.
- Requisitos afectados: AUTH-01 (`MODIFIED`), AUTH-07 (`ADDED`). Resuelve OQ-34 al archivarse.
- Sin migración. Cambia el código de respuesta de rutas que hoy responden 403 por sesión ausente: es un cambio visible para clientes de la API, que se revisa por lote.
- Solapes: `access-control` (rutas de equipo e invitaciones) y `add-route-guard-behavior-test` (misma superficie de rutas); el orden lo fija el arquitecto.
