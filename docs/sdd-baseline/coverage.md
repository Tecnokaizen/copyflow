# Cobertura SDD de las 17 capacidades

Estado de `main` a 02/12/2026 tras la integración ordenada de SDD-035 (#198, #196, #195, #197, #200, #199); las propuestas en PR abierta se indican aparte. Se actualiza en la misma PR que archiva cada baseline. Definiciones y niveles: `capabilities.md`. Preguntas abiertas: `open-questions.md`. Evidencias por requisito: `evidence/<capacidad>.md`.

**Columnas.**
- *Inventariada*: la capacidad está inventariada en la auditoría SDD inversa (`claude/auditoria-sdd-inverso-copyflow-2026-11-29`, módulos M01–M23). **No** significa que sus requisitos estén vinculados a código.
- *Especificada*: existe spec en `openspec/specs/`. Entre paréntesis, dónde está (`main` o PR abierta).
- *Verificada*: resultado registrado de las pruebas ligadas a los requisitos (CI Release gate, run 46917402187 sobre `f3084b1`). Un requisito sin ejecución registrada no cuenta.
- *Production*: lo observado en el catálogo de Production (solo lectura) o en la app desplegada.

| # | Capacidad | Prio | Inventariada | Especificada | Requisitos | Verificada | Production | OQ abiertas | Siguiente paso |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `platform-tenancy` | P0 | Sí (M01) | Sí (`main`) | 7 | 4 PASS · 2 parciales · 1 no ejecutada (TEN-06) | App y BD | OQ-09…12 | Change `add-tenant-slug-immutability` (Carril A) |
| 2 | `platform-security` | P0 | Sí (transversal) | Sí (`main`) | 7 | 7 PASS (test de guardas sintáctico, OQ-32) | BD observada | OQ-30, OQ-32 | Decidir OQ-30 (N2); change `revoke-anon-structural-table-privileges` propuesto en #203 |
| 3 | `auth-session` | P0 | Sí (M02) | No en `main` (propuesta en #202) | 6 propuestos | Sin registrar hasta fusionar | — | OQ-34 | Fusionar #202 |
| 4 | `access-control` | P0 | Sí (M06) | No en `main` (propuesta en #202) | 6 propuestos | Sin registrar hasta fusionar | — | OQ-34 | Fusionar #202 |
| 5 | `orders-core` | P0 | Sí (M08, M16) | Sí (`main`) | 6 | 5 PASS · 1 parcial (ORD-01) | App y BD | OQ-20, OQ-21 | Change `add-order-unarchive-and-balance-guard` (Carril C) |
| 6 | `orders-finance` | P0 | Sí (M09) | Sí (`main`) | 8 | FIN-01…04 PASS; FIN-05…08 PASS con evidencias del protocolo C (C4 pendiente); escenarios QUO-09 de FIN-06 PASS (10/12/2026) | App y BD | OQ-22 | C4: impresión física en SUR4 |
| 7 | `ops-release` | P0 | Sí (M22) | Sí (`main`) | 7 | 7 PASS en CI; backup real sin verificar | Interlock en app; runner no observable | OQ-31, OQ-33, OQ-37 | Decidir OQ-33 (suites fuera de CI) y OQ-37 (restauración real); changes propuestos en #203 |
| 8 | `billing-plans` | P1 | Sí (M04, M05) | Sí (`main`) | 9 | 8 PASS · 1 parcial (BIL-03) | App y BD; modo Stripe sin confirmar | OQ-01, 02, 07, 08, 13…18 | Reconciliación Live de solo lectura hecha (OQ-13/14, en #203); Stripe Test pendiente de acceso de Ruben; changes de impagos propuestos en `main` (#199, sin implementar) |
| 9 | `onboarding` | P1 | Sí (M03) | Sí (`main`) | 4 | 4 PASS | App y BD | OQ-05 | Change `add-abandoned-checkout-expiry` propuesto en `main` (#199, sin implementar) |
| 10 | `files-storage` | P1 | Sí (M11) | No en `main` (propuesta en #202) | 6 propuestos | Sin registrar hasta fusionar | — | OQ-06 | Fusionar #202 |
| 11 | `quotes` | P1 | Sí (M12) | Sí (`main`) | 9 | QUO-01…06 PASS (run 46917402187); QUO-07…09 PASS (CI de #222 y #224, 10/12/2026) | App desplegada: QUO-07/08 en `dpl_GL8BcwDarB2ZuoW3uyceL58qPcKW`, QUO-09 en `dpl_hnvP8QdgAwwjavst56CY7hW3nRa2` (10/12/2026) | — | — |
| 12 | `clients` | P1 | Sí (M13) | No en `main` (propuesta en #202) | 5 propuestos | Sin registrar hasta fusionar | — | — | Fusionar #202 |
| 13 | `team-operative` | P1 | Sí (M07) | No en `main` (propuesta en #202) | 5 propuestos | Sin registrar hasta fusionar | — | OQ-33 | Fusionar #202 |
| 14 | `orders-collaboration` | P2 | Sí (M10) | No en `main` (propuesta en #202) | 6 propuestos | Sin registrar hasta fusionar | — | — | Fusionar #202 |
| 15 | `catalogs-settings` | P2 | Sí (M14, M18) | No en `main` (propuesta en #202) | 6 propuestos | Sin registrar hasta fusionar | — | OQ-33 | Fusionar #202 |
| 16 | `kiosk` | P2 | Sí (M19) | No en `main` (propuesta en #202) | 6 propuestos | Sin registrar hasta fusionar | — | OQ-35 | Fusionar #202; decidir OQ-35 |
| 17 | `activity-audit` | P2 | Sí (M15) | No en `main` (propuesta en #202) | 5 propuestos | Sin registrar hasta fusionar | — | OQ-36 | Fusionar #202 |

**Resumen.** 17 inventariadas a nivel de auditoría · 7 especificadas y fusionadas en `main` · 10 con baseline propuesta en #202 (57 requisitos, pendiente de revisión del arquitecto y de fusión) · 44 requisitos fusionados: 39 PASS (OPS-07: restauración solo en CI, copia real sin restauración verificada), 4 parciales y 1 no ejecutada (TEN-06).

**Notas.**
- «Propuesta en PR» no es vigente: lo vigente es `openspec/specs/` en `main`. Las filas 3, 4 y 10–17 pasan a «`main`» cuando se fusione #202.
- Cifras de requisitos en `main`: TEN 7, SCY 7, ORD 6, FIN 8, OPS 7, BIL 9, ONB 4, QUO 9 (filas de `orders-finance` y `quotes` actualizadas el 10/12/2026 al archivar `fix-quote-print-items-and-separator` y `add-quote-footer-center-alignment`, SDD-053; el resto de filas mantiene el estado de 02/12/2026). Propuestos en #202: AUTH 6, ACC 6, FIL 6, QUO 6, CLI 5, TEM 5, CAT 6, COL 6, ACT 5, KIO 6.
- Ninguna capacidad figura como «Production» por estar archivada: la disponibilidad sale de cada matriz de evidencias.
