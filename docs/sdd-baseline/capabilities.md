# Capacidades, niveles y clases de merge

Índice canónico del trabajo bajo SDD. Principios: `docs/constitution.md`. Preguntas abiertas y deuda técnica: `docs/sdd-baseline/open-questions.md`.

## 1. Baseline de referencia

| Dato | Valor |
|---|---|
| Commit de `main` | `139b3c3` (merge de #191, SEC-2), 01/12/2026 |
| Despliegue Production | `dpl_En6qsvExk…`, app y base de datos con SEC-2 aplicada |
| Migraciones | 95; cabeza `20261129220000_invitation_token_server_only_v1` |
| Paridad Git = Staging = Production | Sí; hash `ae77a11f4c03497a851ceebdfedfaba5` sobre `versión_nombre` |
| Última ejecución de CI registrada como verificación | Release gate, run 46917402187 sobre `f3084b1` (02/12/2026) |
| Baseline inicial transversal | 17 capacidades con spec vigente en `openspec/specs/` y 101 requisitos; certificación en `baseline-certification.md` |

Toda baseline de comportamiento se redacta sobre un commit de `main` y lo registra; se reverifica si `main` avanza sobre esa zona.

## 2. Las 17 capacidades

«Carril» indica con qué trabajo arranca cada una: **A** P0 y piloto, **B** monetización y onboarding (no espera a A), **C** correcciones funcionales, *demanda* = baseline al primer uso. El estado de cobertura de cada una está en `coverage.md`.

| # | Capacidad | Prefijo | Prio | Carril | Módulos | Regla de la que es dueña |
|---|---|---|---|---|---|---|
| 1 | `platform-tenancy` | TEN | P0 | A | M01 | Host→tenant, fallo cerrado, tenant inactivo, tenant nunca del cliente |
| 2 | `platform-security` | SCY | P0 | A | transversal | RLS, grants, `SECURITY DEFINER`, service role acotado, invariantes de release |
| 3 | `auth-session` | AUTH | P0 | A | M02 | Login, signup, reset, callback PKCE, 401 frente a 403 |
| 4 | `access-control` | ACC | P0 | A | M06 | Roles, invitaciones (token solo servidor tras SEC-2), último owner, transferencia |
| 5 | `orders-core` | ORD | P0 | C | M08, M16 | Alta, ciclo de vida, archivado, concurrencia, numeración, vistas |
| 6 | `orders-finance` | FIN | P0 | C | M09 | Total, cobros, justificantes, líneas e IVA, factura (seguimiento), recibo |
| 7 | `ops-release` | OPS | P0 | A | M22 | Release gate, production guard, migraciones, backups B1.3, entornos |
| 8 | `billing-plans` | BIL | P1 | B | M04, M05 | Planes, features efectivas, Stripe, cuotas, ofertas, derechos |
| 9 | `onboarding` | ONB | P1 | B | M03 | Alta de pago idempotente y reanudable |
| 10 | `files-storage` | FIL | P1 | B | M11 | R2, cuota y límite, borrado diferido |
| 11 | `quotes` | QUO | P1 | C | M12 | Versiones, PDF oficial inmutable, conversión |
| 12 | `clients` | CLI | P1 | C | M13 | CRUD e importación |
| 13 | `team-operative` | TEM | P1 | C | M07 | Personal ≠ acceso; elegibilidad (la consume `orders-core`) |
| 14 | `orders-collaboration` | COL | P2 | demanda | M10 | Post-its, secuencia de trabajo, vistas de ficha |
| 15 | `catalogs-settings` | CAT | P2 | demanda | M14, M18 | Catálogos, estados, ajustes |
| 16 | `kiosk` | KIO | P2 | demanda | M19 | Capacidad dormida |
| 17 | `activity-audit` | ACT | P2 | demanda | M15 | `activity_log` |

**Posteriores (fuera de las 17):** `documents-print` (M17) y `ai-voice-orders` (M20). Hasta decidirlas, el ledger de IA (BR-32) queda como pregunta abierta en `billing-plans`.

### Fronteras: qué capacidad escribe la regla y cuál la consume

| Regla | Dueña | Consumidoras |
|---|---|---|
| Elegibilidad de asignación | `team-operative` | `orders-core` |
| Membresías e invitaciones | `access-control` | `team-operative`, `auth-session` |
| Features efectivas (plan + override) | `billing-plans` | `files-storage`, `quotes`, `orders-collaboration`, `clients` |
| Ciclo de vida y archivado de pedido | `orders-core` | `orders-finance` |
| Estado inicial único y flags | `catalogs-settings` | `orders-core` |
| Activación de tenant por pago | `onboarding` | `billing-plans`, `platform-tenancy` |

### Cobertura

*Sin spec* (nada archivado) → *Parcial* (baseline mínima archivada, matriz con evidencias, preguntas abiertas clasificadas) → *Completa* (módulos del alcance cubiertos y verificación registrada por requisito).

Tras SDD-036 las 17 capacidades están en *Parcial*; ninguna está en *Completa*. *Parcial* acredita que lo especificado está vinculado a evidencia, no que la capacidad esté cubierta de forma exhaustiva.

El estado vigente de las 17 capacidades está en `coverage.md` (inventariada, especificada, verificada, Production); se actualiza en la PR que archiva cada baseline.

## 3. Niveles de aprobación

| Nivel | Qué cubre | Quién aprueba |
|---|---|---|
| **N0** | Baselines de comportamiento ya implementado sin hallazgos sospechosos; `fix-*` contra spec vigente; `setup-*`; matrices; documentación histórica; decisiones rutinarias dentro de un change aprobado | Claude, con informe en la PR; supervisión posterior del arquitecto |
| **N1** | `add-*` y `change-*` técnicos dentro del alcance aprobado | Arquitecto (ChatGPT) |
| **N2** | Precios, planes, derechos, acceso según estado de suscripción, retención o borrado de datos de clientes, comportamiento visible a clientes finales, capacidades fuera de las 17, cambios de la arquitectura inmutable | Propietario (Ruben), en lote |

## 4. Clases de merge

| Clase | Alcance | Condición |
|---|---|---|
| **M-A** | Solo `openspec/**`, `docs/**`, agentes, CI sin runtime | CI verde y revisión arquitectónica |
| **M-B** | Runtime de bajo riesgo, sin migración y fuera de los dominios reservados | Solo dentro de un bloque de trabajo previamente autorizado por el propietario, con aprobación arquitectónica, CI verde y validación proporcional al riesgo |
| **M-C** | Dominios reservados (`docs/constitution.md` §3) | Autorización expresa del propietario, PR por PR |

Las migraciones en Production exigen autorización independiente, backup B1.3 verificado (<2 h) y verificación posterior (patrón SDD-027). **Una migración pendiente de aplicar en Production a la vez.**

## 5. Convenciones

- **Requisitos:** `### Requirement: <PREFIJO>-<nn> …`; una regla verificable; SHALL o MUST en el cuerpo (en inglés) y ≤ 500 caracteres; al menos un escenario `#### Scenario:` con WHEN/GIVEN y THEN; prosa en español. IDs inmutables: se retiran con `REMOVED`, no se reutilizan.
- **Evidencias fuera de la spec:** una matriz por capacidad en `docs/sdd-baseline/evidence/<capacidad>.md`, una fila por requisito. Evidencia por símbolo (RPC, política, ruta, test), no por línea.

  | ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
  |---|---|---|---|---|---|
  | ORD-03 | Propuesto / Aprobado (nivel, fecha, PR) | Ausente / Parcial / Implementado (commit) | No ejecutada / PASS / FAIL (fecha, commit, runner, enlace) | ver abajo | BD · API · Test · Doc |

  Que exista un test no cambia «Verificación»: solo cuenta una ejecución registrada.
- **Disponibilidad:** `Desarrollo` · `Staging` · `Production: app` · `Production: app + BD` · `Desactivado` (flag, plan o Live). Pasa a `Production` solo con evidencia: commit desplegado, entorno, fecha y enlace al informe de verificación.
- **Changes:** nombres `add-` / `fix-` / `change-` / `baseline-<capacidad>-NN` / `setup-`. Una baseline contiene solo `ADDED` de comportamiento ya implementado (≤ 10 requisitos). Un comportamiento sospechoso nunca es requisito: va a `open-questions.md`.
- **Regla de entrada:** antes del primer change de una capacidad *Sin spec*, se archiva su baseline mínima con solo los requisitos que el change modifica o de los que depende.
- **Coordinación entre carriles:** si dos changes comparten spec, ficheros o migraciones, se declara en la PR (campo «Solapes») y el arquitecto fija el orden. `package.json`, el lockfile, `openspec/config.yaml`, `AGENTS.md`, CI y este índice solo cambian en PR propia.
- **Archivo:** cada `archive` viaja en la misma PR que el código. Una spec que crea una capacidad nace con un `Purpose` provisional que hay que reescribir en esa misma PR (`--strict` falla con warnings).

## 6. Niveles de CI (plan SDD-028 §12)

| Nivel | Estado | Qué comprueba |
|---|---|---|
| **L0** | Activo | Node ≥ 22.20, `spec:validate`, deriva de skills (`spec:drift`) en el workflow Specs |
| **L1** | **Activo desde SDD-036** | `openspec validate --archived` (workflow Specs) y `ci/sdd/l1-checks.test.ts` (job App): ninguna spec vigente con `Purpose` provisional ni menor de 50 caracteres, y ningún change archivado con tareas sin completar |
| **L2** | Condición cumplida (≥ 3 capacidades P0 en *Parcial*); sin activar | Mapa ruta→capacidad y exigencia de change en migraciones. Activarlo exige su propio change de CI y decisión del arquitecto |
| **L3** | Pendiente de la baseline v1.0 | ID de requisito ↔ matriz, disponibilidad `Production` con evidencia de despliegue |
