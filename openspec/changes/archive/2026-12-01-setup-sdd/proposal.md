## Why

Gestcopy necesita que el comportamiento acordado viva en Git y no solo en informes sueltos. Tras cerrar F1 (SEC-2 en Production), se adopta OpenSpec 2.2.0 con metodología Spec-Anchored SDD para que cada cambio de comportamiento parta de una spec versionada, con evidencias y disponibilidad registradas por capacidad. Es la base para empezar a la vez los carriles A (P0 y piloto), B (monetización y onboarding) y C (correcciones funcionales).

## What Changes

- Se añade `@fission-ai/openspec` 2.2.0 como devDependency exacta y los scripts `spec:validate`, `spec:list` y `spec:drift`.
- Se inicializa OpenSpec solo en ámbito de proyecto (`.agents/skills/`, enlaces en `.claude/skills/`, `openspec/`) con el perfil `core` y la configuración de contexto, reglas y operaciones de `openspec/config.yaml`.
- Se añade la sección «Gestcopy — reglas para agentes (SDD)» a `AGENTS.md`; `CLAUDE.md` sigue importándolo sin cambios.
- Se crean `docs/constitution.md`, `docs/sdd-baseline/capabilities.md` (17 capacidades, niveles N0/N1/N2, clases de merge M-A/M-B/M-C, baseline de referencia `139b3c3`) y `docs/sdd-baseline/open-questions.md`.
- Se añade el workflow `.github/workflows/specs.yml` (CI nivel L0, informativo) y `ci/sdd/spec-drift.mjs`.
- Sin cambios de código funcional, de runtime de Node, de migraciones, de Supabase, de Stripe ni de la configuración de Vercel.

## Impact

- Capacidades: ninguna (change de gobernanza, `skip_specs: true`).
- Prioridad: P0 (habilita todos los carriles). Nivel de aprobación: N0. Merge: M-A (solo `openspec/**`, `docs/**`, agentes, CI y la devDependency).
- IDs de requisito afectados: ninguno.
- Migraciones: ninguna.
