## Why

La capacidad `auth-session` (sesión, confirmación de correo, recuperación de contraseña y respuestas 401/403/503) protege la entrada de todos los usuarios y no tiene spec vigente. Hay que fijar el comportamiento ya implementado en `main` antes de ampliar la adopción de 401 frente a 403.

## What Changes

- Se crea la spec `auth-session` con 6 requisitos (AUTH-01…AUTH-06) que describen **solo comportamiento ya implementado** en `main` (`f3084b1`), anclado en código, migraciones y pruebas, y comprobado en Production con consultas de solo lectura cuando procede (02/12/2026).
- Sin cambios de código, migraciones ni configuración.
- Lo sospechoso no es requisito: la adopción parcial de 401 frente a 403 (24 rutas con `requireCurrentAccess`, 55 con `getCurrentContext`) queda en OQ-34.
- Matriz de evidencias en `docs/sdd-baseline/evidence/auth-session.md`.

## Capabilities

### New Capabilities
- `auth-session`: Sesión y acceso de usuario en Gestcopy: cómo se distingue una sesión caducada de una falta de permisos, cómo se confirman correos y se recupera la contraseña, y cómo se restringen los destinos de redirección tras autenticarse.

### Modified Capabilities
(ninguna)

## Impact

- Prioridad según `capabilities.md` · nivel N0 · clase de merge M-A (solo `openspec/**` y `docs/**`).
- Requisitos afectados: AUTH-01…AUTH-06 (nuevos, `ADDED`).
- Commit de `main` observado: `f3084b1`. Reverificar si cambian los ficheros citados en la matriz.
