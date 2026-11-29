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
| `resolve` | ninguno, sin entorno | `contents`, `pull-requests`, `deployments`: **read** | Rechaza que se lance desde una ref distinta de `main`. Lee el PR por API, sin hacer checkout del PR. Comprueba: que está abierto, que es del mismo repo (rechaza forks) y que `sha` es exactamente su cabeza. Busca el despliegue de GitHub `Preview` creado por `vercel[bot]` para ese SHA, con último estado `success`, y toma su `environment_url` inmutable (`copyflow-<id>-tecnokaizen.vercel.app`). Comprueba las migraciones del PR. |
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

## Pruebas

- `e2e/staging/guard.test.ts`, modo `pr-preview`:
  - acepta solo URLs inmutables del proyecto, con el tenant `e2e` por override;
  - rechaza alias, otros proyectos, Production, el SHA corto y modos desconocidos;
  - el tráfico solo puede ir al host del despliegue.
- `e2e/preview-pr/resolve.test.ts`: PR del mismo repo y en su cabeza exacta, forks y PRs cerrados, despliegue de `vercel[bot]` en `success`, URL inmutable y migraciones.
- `ci/release-gate/production-safety.test.ts`: el workflow ampliado sigue cumpliendo las reglas de la excepción.
