# Cobertura SDD de las 17 capacidades

Estado de `main` más las PR abiertas, a 02/12/2026 (SDD-034). Se actualiza en la misma PR que archiva cada baseline. Definiciones y niveles: `capabilities.md`. Preguntas abiertas: `open-questions.md`. Evidencias por requisito: `evidence/<capacidad>.md`.

**Columnas.**
- *Inventariada*: la capacidad está inventariada en la auditoría SDD inversa (`claude/auditoria-sdd-inverso-copyflow-2026-11-29`, módulos M01–M23). **No** significa que sus requisitos estén vinculados a código.
- *Especificada*: existe spec en `openspec/specs/`. Entre paréntesis, dónde está (`main` o PR abierta).
- *Verificada*: resultado registrado de las pruebas ligadas a los requisitos (CI Release gate, run 46917402187 sobre `f3084b1`). Un requisito sin ejecución registrada no cuenta.
- *Production*: lo observado en el catálogo de Production (solo lectura) o en la app desplegada.

| # | Capacidad | Prio | Inventariada | Especificada | Requisitos | Verificada | Production | OQ abiertas | Siguiente paso |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `platform-tenancy` | P0 | Sí (M01) | Sí (#195) | 7 | 4 PASS · 2 parciales · 1 no ejecutada (TEN-06) | App y BD | OQ-09…12 | Change `add-tenant-slug-immutability` (Carril A) |
| 2 | `platform-security` | P0 | Sí (transversal) | Sí (#200) | 7 | 7 PASS (test de guardas sintáctico, OQ-32) | BD observada | OQ-30, OQ-32 | Decidir OQ-30 (N2) |
| 3 | `auth-session` | P0 | Sí (M02) | No | — | — | — | — | Baseline mínima AUTH (401 frente a 403, rutas parciales) |
| 4 | `access-control` | P0 | Sí (M06) | No | — | — | — | — | Baseline mínima ACC (roles, último owner, transferencia, invitaciones) |
| 5 | `orders-core` | P0 | Sí (M08, M16) | Sí (#197) | 6 | 5 PASS · 1 parcial (ORD-01) | App y BD | OQ-20, OQ-21 | Change `add-order-unarchive-and-balance-guard` (Carril C) |
| 6 | `orders-finance` | P0 | Sí (M09) | Sí (#197) | 4 | 4 PASS | App y BD | OQ-22 | Ídem |
| 7 | `ops-release` | P0 | Sí (M22) | Sí (#200) | 7 | 7 PASS en CI; backup real sin verificar | Interlock en app; runner no observable | OQ-31, OQ-33 | Decidir OQ-33 (suites fuera de CI) |
| 8 | `billing-plans` | P1 | Sí (M04, M05) | Sí (#196) | 9 | 8 PASS · 1 parcial (BIL-03) | App y BD; modo Stripe sin confirmar | OQ-01, 02, 07, 08, 13…18 | Conectar Stripe (solo lectura) y reconciliar; changes de impagos (#199) |
| 9 | `onboarding` | P1 | Sí (M03) | Sí (#196) | 4 | 4 PASS | App y BD | OQ-05 | Change `add-abandoned-checkout-expiry` (#199) |
| 10 | `files-storage` | P1 | Sí (M11) | No | — | — | — | OQ-06 | Baseline mínima FIL (≤ 10 requisitos) |
| 11 | `quotes` | P1 | Sí (M12) | No | — | — | — | — | Baseline mínima QUO |
| 12 | `clients` | P1 | Sí (M13) | No | — | — | — | — | Baseline mínima CLI |
| 13 | `team-operative` | P1 | Sí (M07) | No | — | — | — | — | Baseline mínima TEM |
| 14 | `orders-collaboration` | P2 | Sí (M10) | No | — | — | — | — | Al primer uso |
| 15 | `catalogs-settings` | P2 | Sí (M14, M18) | No | — | — | — | — | Al primer uso |
| 16 | `kiosk` | P2 | Sí (M19) | No | — | — | — | — | Al primer uso (capacidad dormida) |
| 17 | `activity-audit` | P2 | Sí (M15) | No | — | — | — | — | Al primer uso |

**Resumen.** 17 inventariadas a nivel de auditoría · 7 especificadas, todas en PR abierta y ninguna fusionada aún · 10 sin spec · 44 requisitos: 39 PASS (OPS-07 solo en CI, copia real sin verificar), 4 parciales y 1 no ejecutada.

**Notas.**
- «Especificada en PR» no es vigente: lo vigente es `openspec/specs/` en `main`. Esta tabla pasa a «`main`» cuando se fusiona cada PR.
- Cifras de requisitos: TEN 7, SCY 7, ORD 6, FIN 4, OPS 7, BIL 9, ONB 4.
- Ninguna capacidad figura como «Production» por estar archivada: la disponibilidad sale de cada matriz de evidencias.
