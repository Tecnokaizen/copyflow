<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Gestcopy — reglas para agentes (SDD)

- Gestcopy es el producto; Copyflow, el repositorio. Arquitectura inmutable: 1 core, 1 deployment Production, 1 Supabase, N tenants (`docs/constitution.md`).
- Sin change de OpenSpec no hay cambio de comportamiento: migraciones, `app/api/**`, RLS y reglas de negocio incluidas. Aprobación: N0 Claude, N1 arquitecto, N2 Ruben (`docs/sdd-baseline/capabilities.md`).
- Vigente = `openspec/specs/` en `main`. Observado = `docs/sdd-baseline/`. Git es la única fuente: no copiar documentos del Project.
- **Archivar una spec no significa que esté desplegada.** La disponibilidad se lee en la matriz de evidencias (`docs/sdd-baseline/evidence/`); nunca afirmar «en Production» por estar archivada.
- Antes de proponer, leer la spec de la capacidad. Sin cobertura del área: baseline mínima primero (≤ 10 requisitos).
- Flujo (skills en `.agents/skills/`; Claude Code las ve por enlaces en `.claude/skills/`): `openspec-explore` → `openspec-propose` → `openspec-apply-change` → `openspec-archive-change`; también `openspec-update-change` y `openspec-sync-specs`, y `openspec` como punto de entrada. En Claude Code se invocan como `/openspec-propose`, etc.; en Codex como `$openspec-propose`.
- Comportamiento sospechoso no es requisito: va a `docs/sdd-baseline/open-questions.md`.
- No hay autorización general de merge a `main`. M-A (solo `openspec/**`, `docs/**`, agentes, CI): CI verde y revisión del arquitecto. M-B (runtime de bajo riesgo sin migración): solo dentro de un bloque de trabajo autorizado por Ruben, con aprobación arquitectónica, CI verde y validación proporcional al riesgo. Billing, Stripe Live, derechos efectivos, autenticación, tenancy, RLS, secretos, infraestructura y migraciones de Production exigen autorización expresa de Ruben; aprobar un change no la implica.
- Si tu change comparte dependencias, ficheros o migraciones con otro carril, declararlo en la PR (campo «Solapes») y esperar el orden que fije el arquitecto.
- **Sincronización bidireccional código ↔ spec (regla permanente).** Toda modificación del código que altere comportamiento funcional, reglas de negocio, contratos, restricciones o decisiones técnicas mantiene sincronizados los artefactos de OpenSpec en la misma PR:
  - requisitos y escenarios afectados; `design.md` cuando cambie una decisión técnica; `tasks.md` conforme a la ejecución real;
  - pruebas y matrices de evidencias, con la trazabilidad requisito → código → prueba;
  - no archivar un change con tareas obligatorias pendientes; al archivar, sincronizar los deltas con `openspec/specs/`;
  - ejecutar `npm run spec:validate` y `npm run spec:drift`, y comprobar de forma explícita la correspondencia semántica entre código y especificación: la validación estructural de OpenSpec no la garantiza;
  - las correcciones puramente internas que no alteren comportamiento no requieren inventar nuevos requisitos;
  - ninguna PR funcional se considera terminada mientras su implementación y su especificación diverjan.
- Mantener diferenciados los estados **implementado** (código en una rama o en `main`), **verificado** (evidencia registrada en la matriz) y **desplegado** (comprobado en el entorno); una evidencia pendiente no se registra como realizada.
- Antes de abrir PR: `npm run spec:validate`.
