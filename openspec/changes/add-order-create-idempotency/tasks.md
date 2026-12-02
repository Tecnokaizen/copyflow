## 1. Migración (requiere autorización independiente para Production)

- [ ] 1.1 Crear `supabase/migrations/2026120xxxxxxx_order_create_idempotency_v1.sql`: columnas `idempotency_key uuid` e `idempotency_hash text` (nulas, sin valor por defecto), índice único parcial `(tenant_id, idempotency_key) where idempotency_key is not null` y `GRANT INSERT` de las dos columnas a `authenticated`
- [ ] 1.2 Crear el rollback en `supabase/rollbacks/` (`DROP INDEX`, `REVOKE`, `DROP COLUMN`)
- [ ] 1.3 Comprobar que `release_gate_security_invariants` y el guard de grants siguen en verde

## 2. Aplicación

- [ ] 2.1 `POST /api/orders`: leer `Idempotency-Key` (UUID o 400), calcular la huella e insertar con ambas columnas
- [ ] 2.2 Ante `23505` sobre el índice: recuperar el pedido, 200 `replay: true` si es del mismo miembro y misma huella; 409 si es de otro miembro; 422 `idempotency_key_reuse` si la huella difiere
- [ ] 2.3 Formulario de alta: una clave por intento, reutilizada en los reintentos y renovada tras el éxito

## 3. Pruebas (una por escenario)

- [ ] 3.1 `supabase/tests/phase76_order_create_idempotency.sql`: misma clave dos veces → un solo pedido (ORD-08)
- [ ] 3.2 Misma suite: la clave repetida no consume referencia (la siguiente alta recibe la referencia consecutiva) y deja una sola entrada `order.created` (ORD-08)
- [ ] 3.3 Misma suite: misma clave en otro tenant no choca; sin clave no se deduplica; `UPDATE` de la clave denegado a `authenticated` (ORD-08)
- [ ] 3.3b Misma suite: el `INSERT` que choca (subbloque con excepción) deja intactos `order_number_counters`, `row_version` y la actividad, y la siguiente alta recibe la referencia consecutiva (ORD-08)
- [ ] 3.3c Prueba de dos sesiones `psql` en el job Database: B se bloquea hasta que A confirma y recibe `23505`; si A hace `ROLLBACK`, B inserta (ORD-08)
- [ ] 3.3d E2E Staging: diez altas simultáneas con la misma clave → un 201, nueve 200 `replay`, una fila y una actividad; diez claves distintas → diez referencias consecutivas (ORD-08)
- [ ] 3.4 Pruebas de la ruta en `lib/orders/`: replay 200, otro miembro 409 sin datos ajenos, huella distinta 422, clave inválida 400, sin clave igual que hoy, respuesta perdida y reintento (ORD-08)
- [ ] 3.5 Prueba del formulario: la clave se conserva en el reintento y se renueva tras el éxito
- [ ] 3.6 Añadir la suite al job Database de `release-gate.yml` y comprobar `ci/release-gate/db-suite-coverage.test.ts`

## 4. Verificación y cierre

- [ ] 4.1 Actualizar `docs/sdd-baseline/evidence/orders-core.md` (ORD-08, disponibilidad por entorno) y marcar OQ-21 como resuelta
- [ ] 4.2 Archivar el change en la misma PR que el código y revisar el `Purpose`
- [ ] 4.3 Staging: aplicar la migración y registrar verificación; Production solo con autorización expresa y backup B1.3
