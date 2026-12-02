# Constitución de Gestcopy

Gestcopy es el producto (SaaS multi-tenant para copisterías); Copyflow es el repositorio. Este documento fija lo que no se discute en cada change. Cambiarlo es una decisión N2 del propietario (ver `docs/sdd-baseline/capabilities.md`).

## 1. Arquitectura inmutable

Detalle y diagramas: `docs/Arquitectura inmutable de Copyflow.md`.

1. **Un core de código**, un repositorio.
2. **Un deployment Production** en un único proyecto de Vercel.
3. **Un proyecto Supabase** y una base PostgreSQL compartida.
4. **N tenants** dentro de esa misma aplicación y base de datos.
5. Es la arquitectura objetivo, no una solución provisional. **Nunca** un despliegue, una base de datos o una rama por cliente.

Staging y Preview son entornos de verificación del mismo producto, no variantes.

## 2. Principios de ingeniería

- **El tenant se deriva del host en servidor**, nunca de un dato enviado por el cliente. Host desconocido o tenant inactivo: fallo cerrado.
- **Aislamiento en la base de datos:** RLS en toda tabla; `SECURITY DEFINER` y `service_role` acotados y con permisos explícitos.
- **La lógica de negocio vive sobre todo en PostgreSQL** (funciones, políticas, triggers). Toda regla debe poder anclarse a una función, política, migración o ruta, no solo a la UI.
- **Sin secretos en el repositorio.** Los secretos y las variables de entorno se gestionan fuera de Git.
- **Migraciones:** el historial es inmutable; los cambios de esquema van en dos pasos (aditivo → código → retirada). Si devolver el estado anterior reabriría un fallo de seguridad, la migración se declara «sin rollback por diseño» y se corrige hacia delante.

## 3. Gobernanza SDD (Spec-Anchored, Git como fuente de verdad)

- **Tres estados:** *Observado* (`docs/sdd-baseline/`), *Propuesto* (`openspec/changes/`), *Vigente* (`openspec/specs/` en `main`).
- **Archivar no es desplegar.** La spec archivada es el comportamiento acordado; dónde existe de verdad se lee en la columna «Disponibilidad» de `docs/sdd-baseline/evidence/<capacidad>.md`. Nadie afirma «está en Production» por estar archivada.
- **Sin change de OpenSpec no hay cambio de comportamiento** (migraciones, `app/api/**`, RLS y reglas de negocio incluidas).
- **Aprobar, fusionar y migrar son tres actos distintos.** Ninguno implica los otros.
- **Dominios reservados**, siempre con autorización expresa del propietario: billing, Stripe Live, derechos efectivos, autenticación, tenancy, RLS, secretos, infraestructura y migraciones de Production.
- **No existe autorización general de merge a `main`.** Los merges de bajo riesgo solo se delegan dentro de un bloque de trabajo previamente autorizado.
- **Una sola fuente por dato:** lo vigente, lo observado, las evidencias y las preguntas abiertas tienen una única copia en Git. Los informes del Project son bitácora, no normativa.
