# Cobertura SDD de las 17 capacidades

Estado de `main` a 02/12/2026 tras SDD-036: baseline inicial transversal completa (17 capacidades, 101 requisitos). Se actualiza en la misma PR que archiva o modifica cada spec. Definiciones y niveles: `capabilities.md`. Preguntas abiertas: `open-questions.md`. Evidencias por requisito: `evidence/<capacidad>.md`. Certificación y límites: `baseline-certification.md`.

**Columnas.**
- *Especificada*: existe spec vigente en `openspec/specs/` de `main`.
- *Verificada*: resultado registrado de las pruebas ligadas a los requisitos (CI Release gate, run 46917402187 sobre `f3084b1`). Un requisito sin ejecución registrada no cuenta. «Parciales»: el requisito tiene prueba, pero una parte del escenario no se ejecuta en CI.
- *Production*: lo observado en el catálogo de Production (solo lectura) o en la app desplegada, según la matriz de evidencias.

| # | Capacidad | Prio | Especificada | Requisitos | Verificada | Production | OQ abiertas | Siguiente paso |
|---|---|---|---|---|---|---|---|---|
| 1 | `platform-tenancy` | P0 | Sí | 7 | 4 PASS · 2 parciales · 1 no ejecutada (TEN-06) | App y BD | OQ-09…12 | Carril A: change `add-tenant-slug-immutability` (M-C, espera autorización expresa) |
| 2 | `platform-security` | P0 | Sí | 7 | 7 PASS (test de guardas sintáctico, OQ-32) | BD observada | OQ-30, OQ-32 | Implementación de `revoke-anon-structural-table-privileges` preparada; exige autorización expresa (M-C) |
| 3 | `auth-session` | P0 | Sí | 6 | 6 PASS | App | OQ-34 | Change de política 401/403/404/503 (decidida en SDD-036) |
| 4 | `access-control` | P0 | Sí | 6 | 6 PASS | App y BD | OQ-34 | Ídem |
| 5 | `orders-core` | P0 | Sí | 6 | 5 PASS · 1 parcial (ORD-01) | App y BD | OQ-20, OQ-21 | Carril C: `add-order-unarchive-and-balance-guard` e idempotencia del alta |
| 6 | `orders-finance` | P0 | Sí | 4 | 4 PASS | App y BD | OQ-22 | Ídem |
| 7 | `ops-release` | P0 | Sí | 7 | 7 PASS en CI; restauración real de Production sin verificar | Interlock en app; runner no observable | OQ-31, OQ-33, OQ-37 | Changes OQ-31 y OQ-33; propuesta de restauración trimestral (OQ-37) |
| 8 | `billing-plans` | P1 | Sí | 9 | 8 PASS · 1 parcial (BIL-03) | App y BD; modo Stripe Live observado, Test sin acceso | OQ-01, 02, 07, 08, 13…17 | Carril B: reconciliación Test/Live, entitlements, impagos (#199, sin implementar) |
| 9 | `onboarding` | P1 | Sí | 4 | 4 PASS | App y BD | OQ-05 | Carril B: `add-abandoned-checkout-expiry` y E2E de Stripe |
| 10 | `files-storage` | P1 | Sí | 6 | 6 PASS | App y BD | OQ-06 | Por demanda |
| 11 | `quotes` | P1 | Sí | 6 | 6 PASS | App y BD | — | Por demanda |
| 12 | `clients` | P1 | Sí | 5 | 5 PASS | App y BD | — | Por demanda |
| 13 | `team-operative` | P1 | Sí | 5 | 3 PASS · 2 parciales (suite `phase7` fuera de CI, OQ-33) | App y BD | OQ-33 | Change `bring-manual-suites-into-ci` |
| 14 | `orders-collaboration` | P2 | Sí | 6 | 6 PASS | App y BD | — | Por demanda |
| 15 | `catalogs-settings` | P2 | Sí | 6 | 6 PASS (CAT-06 con una suite SQL fuera de CI, OQ-33) | App y BD | OQ-33 | Por demanda |
| 16 | `kiosk` | P2 | Sí | 6 | 6 PASS | App y BD; canal activo solo en la organización `demo` (OQ-35) | OQ-35 | Sin cambios; finalidad identificada, no se modifica |
| 17 | `activity-audit` | P2 | Sí | 5 | 4 PASS · 1 no ejecutada (ACT-01) | App y BD | OQ-36 | Change `add-activity-log-direct-write-denial-test` |

**Resumen.** 17 de 17 capacidades con spec vigente en `main` · 101 requisitos: 93 PASS, 6 parciales y 2 no ejecutadas (TEN-06, ACT-01) · las 17 están en *Parcial*; ninguna en *Completa*.

**Notas.**
- Lo vigente es `openspec/specs/` en `main`. Archivar una spec no significa que esté desplegada: la disponibilidad sale de cada matriz de evidencias.
- Cifras por capacidad: TEN 7, SCY 7, AUTH 6, ACC 6, ORD 6, FIN 4, OPS 7, BIL 9, ONB 4, FIL 6, QUO 6, CLI 5, TEM 5, COL 6, CAT 6, KIO 6, ACT 5.
- «Cubierta» significa que cada requisito inicial tiene evidencia vinculada o una pregunta abierta. No significa que la capacidad esté especificada de forma exhaustiva: cada baseline tiene como máximo 10 requisitos y declara lo que deja fuera.
