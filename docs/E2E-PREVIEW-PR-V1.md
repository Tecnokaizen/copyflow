# E2E Preview por PR — V1

Resolución SDD-004 (A-5). Amplía [E2E-STAGING-V0.md](E2E-STAGING-V0.md): misma batería, mismo entorno `staging`, mismo tenant `e2e`. Se puede probar la Preview de **un commit concreto de un PR** sin reasignar el alias compartido `e2e.preview.app.gestcopy.com`.

> Estado: implementado en rama, **sin activar**. No modifica secretos, permisos, entornos ni configuración remota de GitHub o Vercel.

## Por qué

El alias compartido sirve un despliegue fijo, el de `gestcopy-staging`. Para probar un PR había que moverlo a mano (procedimiento B de SDD-004). Eso es lento y fácil de olvidar, y no deja constancia de qué versión se probó.

## Uso

GitHub → Actions → **E2E staging** → *Run workflow*:
- Rama: **`main`**. Es obligatorio en modo PR.
- `pr`: el número del PR.
- `sha`: la cabeza exacta del PR, los 40 caracteres.
- `schema_applied_in_staging`: solo si el PR cambia migraciones y ya están aplicadas en Staging.

```bash
gh workflow run e2e-staging.yml --repo Tecnokaizen/copyflow --ref main \
  -f pr=189 -f sha=<40-hex>
```

Si no se rellenan entradas, el workflow se comporta como siempre: usa el alias.

## Flujo

| Job | Secretos | Permisos | Qué hace |
|---|---|---|---|
| `resolve` | ninguno, sin entorno | `contents`, `pull-requests`, `deployments`, `checks`, `actions`: **read** | Rechaza que se lance desde una ref distinta de `main`. Lee el PR por API, sin hacer checkout del PR. Comprueba: que está abierto, que es del mismo repo (rechaza forks) y que `sha` es exactamente su cabeza. Busca el despliegue de GitHub `Preview` creado por `vercel[bot]` para ese SHA, con último estado `success`, y toma su `environment_url` inmutable (`copyflow-<id>-tecnokaizen.vercel.app`). Comprueba las migraciones del PR. |
| `e2e` | `E2E_USER_PASSWORD`, `VERCEL_AUTOMATION_BYPASS_SECRET` (entorno `staging`, con revisores) | `contents`, `pull-requests`: **read** | Hace checkout de **`main`** (`github.sha`), nunca del PR. Ejecuta el guard en modo `pr-preview`, los recorridos y presupuestos/PDF. Después comprueba que la cabeza del PR no ha cambiado. |

## Controles

| Requisito (A-5) | Cómo se cumple |
|---|---|
| PR y SHA exactos | Entradas `pr` y `sha`. `validatePullRequest` exige 40 hex y que coincida con la cabeza. |
| Verificación del despliegue Vercel | Despliegue de GitHub `Preview` de `vercel[bot]` para ese SHA, con estado `success`. URL inmutable; se rechazan los alias de rama, que se mueven. |
| Identificación inequívoca | `run-name` con PR y SHA, resumen del job (SHA, despliegue, cabeza al terminar), artefacto `e2e-staging-pr<N>-<sha>-<run>` y `E2E_DEPLOYMENT_SHA` en `report.json`. |
| Aislamiento de Production | Guard antes de cualquier petición de red: Supabase Staging por hash del ref, bucket Staging, sin `VERCEL_ENV=production`. El tráfico del navegador se clasifica y cualquier petición a Production hace fallar la ejecución. En modo PR solo se permite el host del despliegue. |
| Compatibilidad de esquema | La BD de Staging es compartida. Si el PR cambia `supabase/migrations/`, `resolve` falla salvo que `schema_applied_in_staging=true`. Esa confirmación queda en el resumen. |
| Permisos mínimos | `permissions: contents: read` a nivel global. Los jobs solo añaden lecturas. No hay ningún `write`: el release gate lo prohíbe. |
| Secretos | Solo los dos de siempre, solo en el job `e2e` y solo a través del entorno `staging`. `resolve` no tiene entorno. |
| Código no confiable con secretos | Se lanza desde `main`, así que el workflow y los tests vienen de `main`. El PR solo aporta su despliegue de Vercel, que corre con las variables de Preview. Nunca se ejecuta en el runner código del PR. |
| Forks | Se rechazan en `resolve`. |
| Concurrencia | `concurrency: e2e-staging`, sin cancelar ejecuciones en curso. Es compartida con el modo alias. |
| Artefactos redactados | Igual que en V0: sin trazas de Playwright, con el redactor y un escaneo final en busca de secretos. |
| Resultado vinculado al commit | Run, resumen y artefacto nombrados con el SHA. *Check run* en el commit del PR: **no**, porque necesitaría `checks: write` y el release gate solo admite tokens de solo lectura. Ver *Decisiones pendientes*. |
| Limpieza de datos sintéticos | Ver *Limpieza*. |

## Limpieza

V0 no borra nada: cada ejecución añade un cliente, un pedido, un archivo y un presupuesto al tenant `e2e`, con un identificador de ejecución en los nombres. El modo PR mantiene ese contrato. CI no tiene `service_role` y no debe tenerlo.

Propuesta, pendiente de aprobación:
- Un script de terminal de confianza, `e2e/staging/cleanup.ts`:
  - en modo simulación por defecto;
  - solo actúa sobre el tenant `e2e`;
  - solo toca entidades con el prefijo de ejecución y de más de N días;
  - respeta la inmutabilidad de pedidos archivados y presupuestos preparados, archivando en lugar de borrar;
  - borra de R2 Staging solo objetos bajo `orders/<tenant e2e>/`.
- Se ejecuta a mano, como `seed.ts`.

## Decisiones pendientes

1. **Check run en el PR.** Hay dos opciones:
   - Una GitHub App con permiso `checks: write` y su propio secreto, aislada en un job sin secretos de Staging.
   - Permitir `checks: write` en un job sin secretos. Para eso hay que cambiar `production-safety.ts`.

   Las dos cambian controles existentes. No se ha hecho ninguna.
2. **Entorno `staging`.**
   - Hoy exige una revisión: el primer intento del run 46314527751 se quedó `waiting` y falló a los 2 s; el segundo se aprobó.
   - Si se restringen ramas, el modo PR solo necesita `main`.
3. **Limpieza:** aprobar el script descrito arriba.

## Revisión SDD-005

| Punto | Estado |
|---|---|
| Workflow y tests desde una ref confiable de `main` | `resolve` rechaza cualquier ref distinta de `refs/heads/main`. Los dos jobs hacen checkout de `github.sha`, que es `main`. `resolve` no hace checkout del PR. |
| SHA efectivo del despliegue | Se toma del despliegue de GitHub que crea `vercel[bot]` para ese SHA (`deployment.sha`), igual a la cabeza exacta del PR. La URL es inmutable y por despliegue (se rechazan los alias de rama). Al final se comprueba que la cabeza del PR no se movió. |
| Credenciales sintéticas entregadas al código candidato | **Riesgo real:** la contraseña del usuario E2E se teclea en una página servida por el código del PR, y la cabecera de bypass de Vercel llega a su servidor. Mitigaciones: (1) **solo autores de confianza** (`author_association` OWNER, MEMBER o COLLABORATOR), además de excluir forks; (2) la Preview de cualquier rama ya se ejecuta con las variables de Preview, que incluyen credenciales de Staging más potentes, así que el control efectivo es quién puede subir ramas; (3) recomendación: rotar la contraseña E2E y el secreto de bypass si alguna vez se ejecuta sobre código no revisado. Activarlo requiere aceptar este riesgo de forma expresa. |
| Aislamiento de Supabase y R2 | Guard antes de cualquier petición (hash del ref de Staging, bucket de Staging, sin `VERCEL_ENV=production`). Clasificación del tráfico del navegador: cualquier petición a Production hace fallar la ejecución. URLs presignadas comprobadas contra el bucket de Staging. |
| Privilegios mínimos de las cuentas E2E | El usuario E2E es propietario **solo** del tenant `e2e` (la prueba de aislamiento exige que no sea miembro de `demo`). **Pendiente:** comprobar si los recorridos (cobros, presupuestos) funcionan con rol `admin` y, si es así, rebajarlo en `seed.ts`. |
| Compatibilidad de migraciones | Si el PR cambia `supabase/migrations/`, `resolve` falla salvo `schema_applied_in_staging=true`, que queda registrado en el resumen. |
| Concurrencia | Grupo `e2e-staging`, compartido con el modo alias, sin cancelar ejecuciones en curso. |
| Limpieza de datos sintéticos | Sin cambios respecto a V0 (no se borra). Script de terminal de confianza propuesto, pendiente de aprobación. |
| Secretos y artefactos | Solo dos secretos, solo en el job con entorno `staging`. Artefactos redactados sin trazas. Ningún permiso `write` (no se amplía a `checks: write`). |

## Revisión del SHA candidato antes de usar secretos (SDD-006)

1. **Automática** (`resolve`, sin secretos): los jobs *App* y *Database* del release gate deben estar `completed/success` **en ese mismo SHA** y venir de `github-actions`. Si no han corrido, siguen en curso o han fallado, se aborta.
2. **Humana** (entorno `staging`, revisores obligatorios). **Requisito previo de activación (SDD-007):** hoy el entorno `staging` **no** tiene *Required reviewers*. `resolve` lee las reglas del entorno y **aborta si no hay una regla `required_reviewers` con al menos un revisor**, o si no puede leerlas (fail-closed). Activar el modo PR exige primero que el propietario configure esa regla. el resumen de `resolve` publica el enlace `compare/main...<sha>`. El revisor aprueba el despliegue al entorno **después de leer ese diff exacto**. El `run-name` muestra el PR y el SHA, así que la aprobación queda ligada a la versión revisada. Si la cabeza del PR cambia, el resultado no vale (comprobación final del job `e2e`).

Esto complementa el filtro de autores de confianza. No añade permisos `write` ni toca configuración remota: la revisión humana usa la regla de revisores que el entorno `staging` ya tiene.

## Pruebas

- `e2e/staging/guard.test.ts`, modo `pr-preview`:
  - acepta solo URLs inmutables del proyecto, con el tenant `e2e` por override;
  - rechaza alias, otros proyectos, Production, el SHA corto y modos desconocidos;
  - el tráfico solo puede ir al host del despliegue.
- `e2e/preview-pr/resolve.test.ts`: PR del mismo repo y en su cabeza exacta, forks, autores no confiables, PRs cerrados, release gate no superado en el SHA, despliegue de `vercel[bot]` en `success`, URL inmutable y migraciones.
- `ci/release-gate/production-safety.test.ts`: el workflow ampliado sigue cumpliendo las reglas de la excepción.
