## 1. Redacción y verificación

- [x] 1.1 Verificar los requisitos contra el código de `main` (`f3084b1`)
- [x] 1.2 Registrar las preguntas abiertas en `docs/sdd-baseline/open-questions.md`

## 2. Pruebas

- [x] AUTH-01: `lib/tenant/access.test.ts`
- [x] AUTH-02: `lib/tenant/access.test.ts` (log y respuesta privada)
- [x] AUTH-03: `lib/auth/safe-next-path.test.ts`, `lib/auth/confirm-callback.test.ts`
- [x] AUTH-04: `lib/auth/confirm-callback.test.ts`, `lib/auth/auth-code-probe.test.ts`
- [x] AUTH-05: `lib/auth/confirm-callback.test.ts`
- [x] AUTH-06: `lib/auth/recovery-callback.test.ts`

## 3. Cierre

- [x] Crear `docs/sdd-baseline/evidence/auth-session.md`
- [x] `npm run spec:validate` en verde
- [x] Archivar el change y reescribir el `Purpose` de la spec creada
