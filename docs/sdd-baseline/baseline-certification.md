# Certificación de la baseline inicial transversal

**Fecha:** 02/12/2026 · **Hito:** SDD-036 · **Base:** `main` en `ab63db2dad47df615a944e69eb4efff694aaa714` (tras fusionar #203) · **Nivel:** N0 propone, N1 revisa.

## Qué se certifica

Que existe una baseline inicial para las 17 capacidades del producto, con 101 requisitos, cada uno ligado a evidencia o a una pregunta abierta, y que esa baseline es coherente con el código de `main`.

## Qué no se certifica

- **No es cobertura exhaustiva.** Cada baseline tiene como máximo 10 requisitos y recoge el comportamiento observado más relevante. Hay comportamiento sin especificar.
- **No es despliegue.** Que una spec esté en `main` no significa que lo descrito esté en Production; la disponibilidad se lee en las matrices de `docs/sdd-baseline/evidence/`.
- **No es validación de negocio.** Los requisitos describen lo que el sistema hace, no que sea lo deseable. El comportamiento sospechoso está en `open-questions.md`, no en requisitos.
- Ninguna capacidad pasa a *Completa*: las 17 están en *Parcial*.

## Resultado

| Concepto | Cifra |
|---|---|
| Capacidades con spec vigente en `main` | 17 de 17 |
| Requisitos iniciales | 101 |
| Requisitos con verificación PASS registrada | 93 |
| Requisitos con verificación parcial | 6 (BIL-03, ORD-01, dos de `platform-tenancy`, dos de `team-operative`; los de `team-operative` dependen de la suite manual `phase7`, OQ-33) |
| Requisitos sin ejecución registrada | 2 (TEN-06, ACT-01) |

Detalle por capacidad en `coverage.md`.

## Método y base de la evidencia

- **Spec:** `openspec/specs/` en `main`; se valida con `npm run spec:validate` (modo estricto).
- **Verificación:** solo cuentan las ejecuciones registradas del Release gate (run 46917402187 sobre `f3084b1`). Un requisito con prueba no ejecutada no cuenta como PASS.
- **Production:** consultas de solo lectura a la base y a Stripe Live el 02/12/2026. Stripe Test no es accesible desde esta sesión.
- **Coherencia con el código:** `npm run spec:drift` en CI.

## Preguntas abiertas que condicionan la lectura

Las vigentes están en `open-questions.md`. Las que afectan a esta certificación:

- OQ-33: suites SQL fuera de CI (afecta a `team-operative` y CAT-06).
- OQ-36: ACT-01 sin prueba de denegación (change `add-activity-log-write-denial-test`).
- OQ-37: sin restauración real de un dump de Production (change `add-quarterly-restore-drill`).
- OQ-30, OQ-31, OQ-34: seguridad y política de códigos de estado, con changes propuestos y sin implementar.

## Nivel L1 de CI

Con esta certificación se activa L1 (`capabilities.md` §6): `openspec validate --archived` en el workflow `Specs` y `ci/sdd/l1-checks.test.ts` (Purpose definitivo en cada spec y changes archivados con todas las tareas hechas). L2 cumple su condición de activación (≥ 3 capacidades P0 en *Parcial*) y no se activa en esta PR; L3 queda para v1.0.

## Transición

A partir de esta certificación, las especificaciones evolucionan solo mediante changes de OpenSpec. Los informes SDD numerados se limitan a hitos y decisiones que requieran intervención.
