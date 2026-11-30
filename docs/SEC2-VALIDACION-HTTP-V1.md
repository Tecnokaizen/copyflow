# SEC-2 — Validación HTTP de extremo a extremo (V1)

Resolución SDD-005 §3. Recorrido reproducible para ejecutarlo desde **Claude Code local en el Mac mini**, porque la sesión en la nube no tiene ruta de red hacia Vercel ni Supabase. **Solo Staging**, cuentas sintéticas y un buzón de prueba. Nada en Production.

## 0. Requisitos previos

| Elemento | Valor |
|---|---|
| Despliegue a probar | La Preview de #191 en su última cabeza: `copyflow-<id>-tecnokaizen.vercel.app`, tomada de *Deployments* en el PR o con `vercel ls`. Anotar el SHA exacto. |
| Tenant | `e2e`, con el override de Preview: abrir `https://<preview>/auth/login?tenant=e2e` |
| Usuario operador | El propietario sintético del tenant `e2e` (`seed.ts` de E2E-STAGING-V0). La contraseña la introduce Ruben; Claude no la maneja. |
| Buzón de prueba | Un buzón controlado por Ruben que admita alias `+` (p. ej. `pruebas+sec2-a@…`, `pruebas+sec2-b@…`). Nunca direcciones de clientes. |
| BD de Staging | Solo lectura para verificar, con el MCP de Supabase (proyecto `gestcopy-staging`). La migración `20261129220000` debe estar aplicada (lo está desde el 29/11). |
| Navegador | El integrado de Claude o Chrome, con las DevTools abiertas en *Network* para revisar las respuestas |

Antes de empezar, Claude local comprueba:
1. que la URL es inmutable y su SHA coincide con la cabeza de #191;
2. que las peticiones del navegador van a Supabase Staging y nunca a Production;
3. que `select count(*) from public.tenant_invitations where status='pending'` está anotado como línea base.

## 1. Recorrido

Cada paso indica qué se hace, la respuesta HTTP esperada y la comprobación en la BD. **En ningún paso debe aparecer un campo `token` en una respuesta JSON del navegador.** Se revisan con el filtro `token` de la pestaña *Network*.

| # | Acción | Esperado |
|---|---|---|
| 1 | El propietario invita a `+sec2-a` (rol staff) desde Equipo | `POST /api/team/invitations` → 200/201 sin `token`. Llega un email con el enlace `/invitations/accept?token=…`. BD: 1 fila `pending` y `send_attempts=1`. |
| 2 | Reenviar enseguida | `POST /api/team/invitations/{id}/resend` → 429 (GTC01, cooldown de 60 s). No llega email. |
| 3 | Esperar más de 60 s y reenviar | 200 sin `token`. Llega un email nuevo. **El enlace del paso 1 ya no sirve:** "La invitación no es válida" o equivalente. BD: `send_attempts=2` y `token_hash` cambiado. |
| 4 | Abrir el enlace del paso 3 en una ventana privada | `POST /api/invitations/preview` → `status: pending` y `requires_login: false` (el email no existe en Auth). |
| 5 | Alta con ese enlace (contraseña sintética generada en el momento, que no se guarda) | `POST /api/invitations/signup` → 200. Sesión iniciada en el tenant `e2e` con rol staff. BD: invitación `accepted` y membership activa. |
| 6 | Volver a abrir el mismo enlace | Invitación no válida (aceptada). No hay segunda membership. |
| 7 | Invitar a `+sec2-b`, que **ya tiene cuenta** (creada antes con el alta normal y sin organización) | Preview → `requires_login: true`. Si se intenta el alta con contraseña: `POST /api/invitations/signup` → **409 `ACCOUNT_EXISTS`**. BD: `encrypted_password` y `updated_at` de esa cuenta **sin cambios**; comparar antes y después con una consulta que solo devuelva `md5(encrypted_password)`. |
| 8 | Iniciar sesión como `+sec2-b` con su contraseña y aceptar | `POST /api/invitations/accept` → 200. Membership creada. |
| 9 | Caducidad: con una invitación nueva a `+sec2-c`, Claude marca **solo esa fila** como caducada en Staging (`update … set expires_at = now() - interval '1 minute' where id = …`) y abre el enlace | Preview → `status: expired`. Alta → rechazada. |
| 10 | Aislamiento: un usuario de otro tenant sintético intenta reenviar la invitación del paso 9 por su id | 403/404. Sin cambios en la BD. |
| 11 | Revocación: el propietario revoca una invitación pendiente y se abre su enlace | `status: revoked`. Alta y aceptación rechazadas. |
| 12 | Concurrencia (opcional en HTTP; ya está cubierta en CI con `phase71`): dos reenvíos casi simultáneos tras el cooldown | Uno 200 y otro 429, o los dos 200 de forma serializada. Solo el último enlace es válido. |

## 2. Confirmación de email y recuperación de contraseña (coordinación con #161 y #162)

- **Ahora, en #191:**
  - una cuenta existente sin confirmar (`+sec2-d`) recibe una invitación → `requires_login: true`;
  - "¿Olvidaste tu contraseña?" → email de recuperación → nueva contraseña;
  - iniciar sesión → aceptar.

  Se anota el comportamiento como línea base. Hoy el texto de error de `/auth/error` está en inglés, un defecto previo que trata #162.
- **Después de integrar #161 (PKCE) y #162**, con #191 rebasado: repetir el mismo punto. El resultado esperado es igual, ahora con el flujo PKCE y los textos en español.
- En ningún caso una invitación cambia la contraseña ni confirma el email de una cuenta existente. Eso solo ocurre por los flujos de Auth del propio usuario.

## 3. Cierre y limpieza

1. Revocar en la app cualquier invitación que quede pendiente.
2. Anotar, sin datos personales:
   - SHA probado y hora;
   - resultado de cada paso;
   - recuento final de invitaciones por estado;
   - prueba de que no hubo `token` en las respuestas (captura con el filtro).
3. Las cuentas sintéticas `+sec2-*` y sus memberships quedan en el tenant `e2e` como datos sintéticos, igual que los de E2E-STAGING-V0. Si se quieren retirar, Ruben las desactiva desde Equipo. No se borra nada en Auth sin una decisión expresa.
4. Pegar el resumen en #191 y en el informe SDD correspondiente.

## 4. Criterio de aceptación

Todos los pasos dan el resultado esperado. Ninguna respuesta contiene `token`. La contraseña de `+sec2-b` no cambia. No hay errores de runtime en la Preview durante la ventana de prueba (`get_runtime_logs` con nivel error). Ninguna petición sale hacia Production.
