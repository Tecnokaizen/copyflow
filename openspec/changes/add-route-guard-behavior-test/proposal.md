## Why

La prueba de guardas de rutas comprueba que cada ruta bajo `app/api` llama a una guarda, pero no que use su resultado ni que proteja todos los métodos HTTP exportados. Una ruta puede llamar a la guarda, ignorar el resultado y seguir, o proteger `GET` y dejar `POST` abierto, y la prueba actual pasaría. Se propone añadir una comprobación de comportamiento acotada.

## What Changes

- `SCY-09` (nuevo): cada método HTTP exportado por una ruta con guarda MUST usar el resultado de la guarda antes de leer datos o escribir, y una ruta pública solo existe como excepción justificada.
- Prueba de CI que recorre las rutas, analiza cada handler exportado y falla si una guarda se llama sin usar su resultado o si un método exportado no la llama.
- Sin cambios de runtime ni de rutas; si la prueba revela rutas que incumplen, se registran como preguntas abiertas antes de corregirlas.

## Capabilities

### New Capabilities
(ninguna)

### Modified Capabilities
- `platform-security`: se añade `SCY-09`.

## Impact

- Prioridad P1 · nivel **N1** · clase de merge **M-A** (solo prueba de CI) con CI verde y revisión del arquitecto. Si revela incumplimientos, su corrección es runtime y exige su propio change.
- Requisitos afectados: SCY-09 (`ADDED`).
- Sin migración.
- Solapes: `ci/release-gate/api-route-guards.test.ts` con cualquier change que añada rutas bajo `app/api`.
