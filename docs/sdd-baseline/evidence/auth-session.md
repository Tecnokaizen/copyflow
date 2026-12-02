# Matriz de evidencias — `auth-session`

Spec: `openspec/specs/auth-session/spec.md` (tras archivar `baseline-auth-session-01`). Convenciones: `docs/sdd-baseline/capabilities.md` §5. Evidencia por símbolo, no por línea.

**Observado sobre `main` `f3084b1`** (02/12/2026). Ejecución de referencia: workflow *Release gate* [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187), success (`npx tsx --test` y suites SQL listadas en `.github/workflows/release-gate.yml`).

Cobertura: **Parcial** (6 requisitos de la baseline mínima). Fuera de la baseline: adopción completa de 401 frente a 403 (OQ-34).

| ID | Aprobación | Implementación | Verificación | Disponibilidad | Evidencias |
|---|---|---|---|---|---|
| AUTH-01 | N0 · baseline-auth-session-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)); limitado a las 24 rutas con `requireCurrentAccess` (OQ-34) | Production: app | App: `resolveCurrentAccess`, `classifyAuthError`, `classifyQueryError`, `sessionExpiredFailure`, `tenantDeniedFailure`, `unavailableFailure` (`lib/tenant/access.ts`), `requireCurrentAccess` (`lib/tenant/access-response.ts`) · Test: `lib/tenant/access.test.ts` |
| AUTH-02 | N0 · baseline-auth-session-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app | App: `accessFailureResponse`, `roleDeniedResponse` (`lib/tenant/access-http.ts`), `logAccessFailure` (`lib/tenant/access-log.ts`), `AUTH_RESPONSE_HEADERS` (`lib/supabase/session-cookies.ts`) · Test: `lib/tenant/access.test.ts` |
| AUTH-03 | N0 · baseline-auth-session-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app | App: `getSafeNextPath` (`lib/auth/safe-next-path.ts`) · Test: `lib/auth/safe-next-path.test.ts`, `lib/auth/confirm-callback.test.ts` |
| AUTH-04 | N0 · baseline-auth-session-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app | App: `EMAIL_OTP_TYPES`, `resolveConfirmRedirect`, `CONFIRMED_COOKIE` (`lib/auth/confirm-callback.ts`), `app/auth/confirm/route.ts` · Test: `lib/auth/confirm-callback.test.ts` |
| AUTH-05 | N0 · baseline-auth-session-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app | App: `CONFIRMED_COOKIE_MAX_AGE_SECONDS`, `confirmedCookieOptions` (`lib/auth/confirm-callback.ts`), `app/auth/confirmed/page.tsx` · Test: `lib/auth/confirm-callback.test.ts` |
| AUTH-06 | N0 · baseline-auth-session-01 | Implementado (`f3084b1`) | PASS (02/12/2026, `f3084b1`, [run 46917402187](https://github.com/Tecnokaizen/copyflow/actions/runs/46917402187)) | Production: app | App: `parseRecoveryCallback`, `recoveryFailureReason`, `recoveryFailurePath` (`lib/auth/recovery-callback.ts`), `app/auth/recovery/route.ts` · Test: `lib/auth/recovery-callback.test.ts` |
