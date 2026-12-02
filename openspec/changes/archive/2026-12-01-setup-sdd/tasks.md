## 1. Instalación

- [x] 1.1 Crear la rama `chore/sdd-baseline` desde `main` (`139b3c3`) y fijar la baseline de referencia en `docs/sdd-baseline/capabilities.md`
- [x] 1.2 Comprobar prerrequisitos: sin `engine-strict` en `.npmrc`, Node local ≥ 22.20.0, `engines` y `.nvmrc` sin tocar
- [x] 1.3 Instalar `@fission-ai/openspec@2.2.0` como devDependency exacta; el lockfile solo añade paquetes
- [x] 1.4 Inicializar con `--tools claude,codex --profile core --language es --scope project` y comprobar que no se escribe nada global

## 2. Configuración y agentes

- [x] 2.1 Configurar `openspec/config.yaml` (contexto, reglas por artefacto, operaciones) sin avisos del CLI
- [x] 2.2 Añadir la sección SDD a `AGENTS.md` con los nombres de skill reales y comprobar que `next dev` no la altera
- [x] 2.3 Mantener `CLAUDE.md` coherente (sigue siendo `@AGENTS.md`)
- [x] 2.4 Crear `docs/constitution.md`, `docs/sdd-baseline/capabilities.md` y `docs/sdd-baseline/open-questions.md`

## 3. CI y cierre

- [x] 3.1 Añadir scripts `spec:validate`, `spec:list`, `spec:drift` y `ci/sdd/spec-drift.mjs` (ignora rutas fuera del repo; probado con y sin deriva)
- [x] 3.2 Añadir el workflow `specs.yml` (L0, informativo, sin secretos) y pasar `production-safety` y eslint
- [x] 3.3 Validar con `npm run spec:validate` y archivar `setup-sdd` con `--skip-specs`
- [x] 3.4 Dejar la PR-A lista para revisión arquitectónica: suites, tipos y lint locales en verde y merge pendiente de aprobación (M-A)
