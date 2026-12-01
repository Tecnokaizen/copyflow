#!/usr/bin/env bash
# SEC-2 · lanzamiento único desde el terminal real del Mac mini (SDD-017/018/019).
#
#   cd <repo copyflow> && bash sec2-mac-run.sh <SHA_COMPLETO>                        # ejecución completa
#   cd <repo copyflow> && bash sec2-mac-run.sh <SHA_COMPLETO> --recover <ID_8_HEX>   # solo recuperación
#
# Orden: SHA remoto → comprobaciones de Vercel (token, equipo, candidato, variables de Resend, bypass) →
# worktree → dependencias fijadas → credenciales de Supabase/Gmail → ejecución → recuperación garantizada
# (antes de borrar el worktree) → informe redactado.
# Los secretos solo viven en el proceso que los necesita; nada se imprime ni va en argumentos.
set -euo pipefail
umask 077

SHA="${1:-}"; [[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "Uso: bash sec2-mac-run.sh <SHA de 40 hex> [--recover <id de 8 hex>]"; exit 2; }
RECOVER_ID=""
if [ "${2:-}" = "--recover" ]; then RECOVER_ID="${3:-}"; [[ "$RECOVER_ID" =~ ^[0-9a-f]{8}$ ]] || { echo "id de ejecución inválido"; exit 2; }; fi
REPO="$(git rev-parse --show-toplevel)"
BRANCH="fix/security-invitation-credentials"
# La ref de Staging no se escribe en el repo (regla del release gate): se compara por SHA-256, como e2e/staging/guard.ts
STAGING_REF_SHA256="1ed7ef14691983eb74c525e6cd3aaf55da28d3a00fd65f9fb0a75d3790a15683"
PROJECT_ID="prj_wtJJCC81akxbIutp3sg0OK9dZIoB"
TEAM_ID="team_RXXeVjLcqaaHxHD9oNkM7CfP"
MAIL_BASE="tecnokaizen@gmail.com"
IMAPFLOW_VERSION="2.12.2"
IMAPFLOW_INTEGRITY="sha512-GnccN3rytpmsbEriYi3R1gLqWnXH2Dp4iAWYcY3sAUNRZ2zpBz8qSB0YSDTa58NSeTA6VGlAPMfbauQo0gnUGA=="
STAMP="$(date +%Y%m%d-%H%M%S)"
WORK="$(mktemp -d)"; TREE="$WORK/copyflow-sec2"; TOOLS="$WORK/tools"
REPORT="$HOME/sec2-informe-${SHA:0:7}-$STAMP.txt"; : > "$REPORT"
CHILD=""; RC=1; RUN_ID="$RECOVER_ID"; VTOKEN=""
on_signal() { echo "Señal recibida: se detiene la ejecución y se recupera." | tee -a "$REPORT"; if [ -n "$CHILD" ]; then kill -TERM "$CHILD" 2>/dev/null || true; fi; }
trap on_signal INT TERM
cleanup_tree() { cd "$REPO" 2>/dev/null || true; git worktree remove --force "$TREE" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup_tree EXIT

# ---------- 1 · SHA ----------
echo "1/6 SHA"
cd "$REPO"
if [ -n "$RECOVER_ID" ]; then
  # recuperación: basta con tener el SHA original (la rama remota puede haber avanzado)
  git cat-file -e "${SHA}^{commit}" 2>/dev/null || git fetch -q origin "$SHA" 2>/dev/null || git fetch -q origin "$BRANCH"
  git cat-file -e "${SHA}^{commit}" 2>/dev/null || { echo "ABORTA: no se puede obtener el commit $SHA"; exit 1; }
else
  git fetch -q origin "$BRANCH"
  [ "$(git rev-parse FETCH_HEAD)" = "$SHA" ] || { echo "ABORTA: la rama remota no está en $SHA"; exit 1; }
fi

# ---------- 2 · Vercel (antes de instalar nada y de pedir credenciales de Supabase/Gmail) ----------
# pre.mjs distingue: token inválido/caducado (GET /v2/user), token sin acceso al equipo/proyecto (GET /v9/projects),
# y problemas del candidato. Registra HTTP, código y mensaje de Vercel, redactados. Códigos de salida: 0 ok, 3 aborta
# sin haber creado nada, 4 problema de autenticación (se ofrece un token explícito).
if [ -z "$RECOVER_ID" ]; then
echo "2/6 Vercel: token, equipo, candidato, variables de Resend y bypass"
cat > "$WORK/pre.mjs" <<'NODE'
import { writeFileSync } from "node:fs";
const { VTOKEN, PROJECT_ID, TEAM_ID, SHA, BRANCH, PRE_OUT } = process.env;
const scrub = (t) => String(t ?? "").split(VTOKEN).join("[REDACTADO]").replace(/Bearer\s+\S+/gi, "Bearer [REDACTADO]").slice(0, 300);
class VErr extends Error { constructor(step, status, code, msg) { super(msg); this.step = step; this.status = status; this.vcode = code; } }
const api = async (step, p, team = true) => {
  const url = `https://api.vercel.com${p}${team ? `${p.includes("?") ? "&" : "?"}teamId=${TEAM_ID}` : ""}`;
  const r = await fetch(url, { headers: { authorization: `Bearer ${VTOKEN}` } });
  if (!r.ok) { let b = {}; try { b = await r.json(); } catch {} throw new VErr(step, r.status, b?.error?.code ?? "?", scrub(b?.error?.message ?? r.statusText)); }
  return r.json();
};
const abort = (m, code = 3) => { console.log(`ABORTA (previo, sin crear nada): ${scrub(m)}`); process.exit(code); };
try {
  await api("token (GET /v2/user)", "/v2/user", false).catch((e) => { throw e instanceof VErr ? Object.assign(e, { auth: "el token es inválido, está caducado o fue revocado" }) : e; });
  const proj = await api("equipo/proyecto (GET /v9/projects)", `/v9/projects/${PROJECT_ID}`).catch((e) => { throw e instanceof VErr ? Object.assign(e, { auth: "el token es válido pero no tiene acceso al equipo/proyecto (scope del token o SSO del equipo)" }) : e; });
  const list = await api("deployments (GET /v6/deployments)", `/v6/deployments?projectId=${PROJECT_ID}&sha=${SHA}&limit=20`);
  const dep = (list.deployments ?? []).find((d) => d.state === "READY" && d.target !== "production" && d.meta?.githubCommitRef === BRANCH);
  if (!dep) abort("no hay un deployment Preview READY de la rama en ese SHA (espera al build)");
  const full = await api("deployment (GET /v13/deployments)", `/v13/deployments/${dep.uid}`);
  const alias = (full.alias ?? []).find((a) => a.includes("-git-fix-security-invitation-credentials-"));
  if (!alias) abort("el deployment no tiene alias de rama");
  const envs = await api("variables (GET /v9/projects/env)", `/v9/projects/${PROJECT_ID}/env?gitBranch=${encodeURIComponent(BRANCH)}`);
  const mine = (envs.envs ?? []).filter((e) => ["RESEND_API_KEY", "EMAIL_FROM"].includes(e.key) && e.gitBranch === BRANCH && (e.target ?? []).includes("preview"));
  if (mine.length !== 2) abort("faltan RESEND_API_KEY/EMAIL_FROM de la rama");
  const lastEnv = Math.max(...mine.map((e) => e.updatedAt ?? e.createdAt));
  if (!(dep.created > lastEnv)) abort(`el deployment (${new Date(dep.created).toISOString()}) no es posterior a las variables de Resend (${new Date(lastEnv).toISOString()}); hay que redesplegar la rama`);
  const bypass = Object.entries(proj.protectionBypass ?? {}).find(([, v]) => v.scope === "automation-bypass")?.[0];
  if (!bypass) abort("no hay secreto de bypass de automatización en el proyecto");
  const probe = await fetch(`https://${dep.url}/auth/login`, { redirect: "manual", headers: { "x-vercel-protection-bypass": bypass } });
  if (probe.status !== 200) abort(`el bypass no da acceso al candidato (HTTP ${probe.status})`);
  writeFileSync(PRE_OUT, JSON.stringify({ url: dep.url, alias }), { mode: 0o600 });
  console.log(`Vercel OK: token y equipo válidos; candidato READY y posterior a las variables de Resend; bypass operativo`);
} catch (e) {
  if (e instanceof VErr) {
    console.log(`Vercel API: ${e.step} → HTTP ${e.status} code=${e.vcode} message=${e.message}`);
    if (e.auth) { console.log(`ABORTA (previo, sin crear nada): ${e.auth}`); process.exit(4); }
    abort(`error de la API de Vercel en ${e.step}`);
  }
  abort(`error inesperado: ${e?.message ?? e}`);
}
NODE
run_pre() { # $1 = token; registra en el informe (redactado)
  set +e
  VTOKEN="$1" PROJECT_ID="$PROJECT_ID" TEAM_ID="$TEAM_ID" SHA="$SHA" BRANCH="$BRANCH" PRE_OUT="$WORK/pre.json" node "$WORK/pre.mjs" 2>&1 | tee -a "$REPORT"
  PRE_RC=${PIPESTATUS[0]}; set -e
}
# a) token del Vercel CLI; se refresca antes con `vercel whoami` (los tokens OAuth del CLI caducan y devuelven 403)
if command -v vercel >/dev/null 2>&1; then vercel whoami >/dev/null 2>&1 || true; fi
for f in "$HOME/Library/Application Support/com.vercel.cli/auth.json" "$HOME/.local/share/com.vercel.cli/auth.json"; do
  if [ -f "$f" ]; then VTOKEN="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).token||"")' "$f")"; break; fi
done
PRE_RC=4
if [ -n "$VTOKEN" ]; then run_pre "$VTOKEN"; else echo "Vercel CLI sin token reutilizable." | tee -a "$REPORT"; fi
# b) si es un problema de autenticación, token explícito por prompt oculto (una sola vez)
if [ "$PRE_RC" -eq 4 ]; then
  echo "El token del Vercel CLI no sirve. Crea uno en https://vercel.com/account/tokens con scope «Tecnokaizen» y caducidad de 1 día (se puede borrar después):" | tee -a "$REPORT"
  read -rsp "Token de Vercel (sin eco): " VTOKEN; echo
  [ -n "$VTOKEN" ] || { echo "ABORTA (previo, sin crear nada): sin token de Vercel" | tee -a "$REPORT"; exit 1; }
  run_pre "$VTOKEN"
fi
[ "$PRE_RC" -eq 0 ] || { echo "Informe: $REPORT"; exit "$PRE_RC"; }
fi

# ---------- 3 · worktree y dependencias ----------
echo "3/6 Worktree en el SHA exacto y dependencias (sin credenciales en el entorno)"
git worktree add -q --detach "$TREE" "$SHA"
[ "$(git -C "$TREE" rev-parse HEAD)" = "$SHA" ]
(cd "$TREE" && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error)
mkdir -p "$TOOLS"
(cd "$TOOLS" && npm init -y >/dev/null && npm i "imapflow@${IMAPFLOW_VERSION}" --save-exact --ignore-scripts --no-audit --no-fund --loglevel=error)
GOT="$(node -e 'const l=require(process.argv[1]);process.stdout.write(l.packages["node_modules/imapflow"].integrity)' "$TOOLS/package-lock.json")"
[ "$GOT" = "$IMAPFLOW_INTEGRITY" ] || { echo "ABORTA: imapflow no coincide con la versión/integridad revisadas"; exit 1; }

# ---------- 4 · credenciales de Supabase y Gmail ----------
echo "4/6 Credenciales de Supabase y Gmail (reutilizadas; sin eco)"
ENVLOCAL="$REPO/.env.local"
SB_URL="$(grep -E '^NEXT_PUBLIC_SUPABASE_URL=' "$ENVLOCAL" | head -1 | cut -d= -f2- | tr -d '"' | sed 's#/*$##')"
[[ "$SB_URL" =~ ^https://([a-z0-9]{20})\.supabase\.co$ ]] || { echo "ABORTA: NEXT_PUBLIC_SUPABASE_URL no es un origen Supabase exacto"; exit 1; }
STAGING_REF="${BASH_REMATCH[1]}"
[ "$(printf %s "$STAGING_REF" | shasum -a 256 | cut -d' ' -f1)" = "$STAGING_REF_SHA256" ] || { echo "ABORTA: .env.local no apunta a Supabase Staging"; exit 1; }
SB_ANON="$(grep -E '^NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=' "$ENVLOCAL" | head -1 | cut -d= -f2- | tr -d '"')"
SB_SERVICE=""
if command -v supabase >/dev/null 2>&1; then
  SB_SERVICE="$(supabase projects api-keys --project-ref "$STAGING_REF" -o json 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const k=JSON.parse(s).find(x=>x.name==="service_role"||x.id==="service_role");process.stdout.write(k?.api_key||"")}catch{}})' || true)"
fi
if [ -z "$SB_SERVICE" ]; then read -rsp "Clave de servicio de Supabase Staging: " SB_SERVICE; echo; fi
IMAP_PASS=""
if [ -z "$RECOVER_ID" ]; then read -rsp "Contraseña de aplicación de Gmail (${MAIL_BASE}; vacía = pegar cada enlace a mano): " IMAP_PASS; echo; fi

run_recovery() { # solo necesita Staging; los secretos van por entorno del subproceso, nunca por argv
  (
    for v in $(compgen -e); do case "$v" in PATH|HOME|TERM|TMPDIR|LANG) ;; *) unset "$v" ;; esac; done
    export SEC2_CLEANUP_RUN="$1" SEC2_SUPABASE_URL="$SB_URL" SEC2_SERVICE_ROLE_KEY="$SB_SERVICE" SEC2_MAIL_BASE="$MAIL_BASE"
    exec "$TREE/node_modules/.bin/tsx" "$TREE/e2e/staging/sec2-invitations.ts"
  ) 2>&1 | tee -a "$REPORT"
}
redact_report() { # defensa adicional: ningún secreto conocido puede quedar en el informe
  S1="$SB_SERVICE" S2="$VTOKEN" S3="$IMAP_PASS" R="$REPORT" node -e '
    const fs=require("fs");let t=fs.readFileSync(process.env.R,"utf8");
    for(const k of ["S1","S2","S3"]){const v=process.env[k];if(v&&v.length>6)t=t.split(v).join("[REDACTADO]")}
    fs.writeFileSync(process.env.R,t,{mode:0o600})'
}

# ---------- 5 · ejecución ----------
if [ -z "$RECOVER_ID" ]; then
echo "5/6 Ejecución"
cat > "$WORK/launch.mjs" <<'NODE'
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
const { VTOKEN, PROJECT_ID, TEAM_ID, SHA, TREE, PRE_OUT } = process.env;
const fail = (m) => { console.log(`ABORTA (previo, sin crear nada): ${m}`); process.exit(3); };
const pre = JSON.parse(readFileSync(PRE_OUT, "utf8"));
const r = await fetch(`https://api.vercel.com/v9/projects/${PROJECT_ID}?teamId=${TEAM_ID}`, { headers: { authorization: `Bearer ${VTOKEN}` } });
if (!r.ok) fail(`no se pudo recuperar el bypass (HTTP ${r.status})`);
const proj = await r.json();
const bypass = Object.entries(proj.protectionBypass ?? {}).find(([, v]) => v.scope === "automation-bypass")?.[0];
if (!bypass) fail("no hay secreto de bypass de automatización en el proyecto");
// entorno mínimo para el script: solo lo necesario, nada heredado
const env = { PATH: process.env.PATH, HOME: process.env.HOME,
  SEC2_SUPABASE_URL: process.env.SB_URL, SEC2_SERVICE_ROLE_KEY: process.env.SB_SERVICE, SEC2_ANON_KEY: process.env.SB_ANON,
  SEC2_CANDIDATE_URL: `https://${pre.url}`, SEC2_BRANCH_URL: `https://${pre.alias}`, SEC2_EXPECTED_SHA: SHA, SEC2_VERCEL_PROJECT_ID: PROJECT_ID,
  VERCEL_TOKEN: VTOKEN, VERCEL_TEAM_ID: TEAM_ID, VERCEL_AUTOMATION_BYPASS_SECRET: bypass,
  SEC2_MAIL_BASE: process.env.MAIL_BASE, SEC2_RUN_AUTHORIZED_BY: "Rubén Calvo (SDD-019)",
  ...(process.env.IMAP_PASS ? { SEC2_IMAP_HOST: "imap.gmail.com", SEC2_IMAP_USER: process.env.MAIL_BASE, SEC2_IMAP_PASS: process.env.IMAP_PASS, SEC2_TOOLS_DIR: process.env.TOOLS } : {}) };
const child = spawn(`${TREE}/node_modules/.bin/tsx`, [`${TREE}/e2e/staging/sec2-invitations.ts`], { env, cwd: TREE, stdio: "inherit" });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill("SIGTERM"));
child.on("exit", (c) => process.exit(c ?? 1));
NODE
FIFO="$WORK/out.fifo"; mkfifo "$FIFO"
tee -a "$REPORT" < "$FIFO" & TEE_PID=$!
set +e
SB_URL="$SB_URL" SB_ANON="$SB_ANON" SB_SERVICE="$SB_SERVICE" VTOKEN="$VTOKEN" PROJECT_ID="$PROJECT_ID" TEAM_ID="$TEAM_ID" \
SHA="$SHA" MAIL_BASE="$MAIL_BASE" IMAP_PASS="$IMAP_PASS" TOOLS="$TOOLS" TREE="$TREE" PRE_OUT="$WORK/pre.json" \
  node "$WORK/launch.mjs" > "$FIFO" 2>&1 &
CHILD=$!
wait "$CHILD"; RC=$?
# si una señal interrumpió el wait, esperar a que el hijo termine su propia limpieza
while kill -0 "$CHILD" 2>/dev/null; do wait "$CHILD" 2>/dev/null; RC=$?; sleep 1; done
wait "$TEE_PID" 2>/dev/null   # el informe está completo antes de leerlo o redactarlo
set -e
RUN_ID="$(grep -oE 'SEC2_CLEANUP_RUN=[0-9a-f]{8}' "$REPORT" | head -1 | cut -d= -f2 || true)"
fi

# ---------- 6 · recuperación e informe ----------
echo "6/6 Recuperación de recursos sintéticos (antes de borrar el worktree) e informe"
RECOVERY_OK=1
if [ -n "$RUN_ID" ] && { [ -n "$RECOVER_ID" ] || [ "$RC" -ne 0 ] || ! grep -q 'PASS CLEAN limpieza verificada' "$REPORT"; }; then
  set +e; run_recovery "$RUN_ID"; REC=${PIPESTATUS[0]}; set -e
  if [ "$REC" -ne 0 ] || ! grep -q 'PASS CLEAN recuperación' "$REPORT"; then RECOVERY_OK=0; fi
fi
# Sin id de recuperación: solo es «no acreditada» si el script de pruebas llegó a ejecutarse (hay líneas PASS/FAIL/INTERRUPTED/RUN);
# un fallo previo (Vercel, candidato, bypass, abort de guardas) no crea recursos.
if [ -z "$RECOVER_ID" ] && [ -z "$RUN_ID" ] && [ "$RC" -ne 0 ]; then
  if grep -qE '^(PASS|FAIL|INTERRUPTED|RUN interrumpida|CLEAN)' "$REPORT"; then
    echo "LIMPIEZA NO ACREDITADA: el script de pruebas se ejecutó y falló sin identificador de recuperación. Revisar a mano tenants 'sec2-*' y usuarios 'e2e-sec2*' en Staging." | tee -a "$REPORT"
    printf 'LIMPIEZA NO ACREDITADA (sin id de ejecución). Informe: %s\n' "$REPORT" > "$HOME/sec2-recuperacion-sin-id-$STAMP.txt"
  else
    echo "El script de pruebas no llegó a iniciar su fase de pruebas: no se creó ningún recurso." | tee -a "$REPORT"
  fi
fi
redact_report
if [ -n "$RECOVER_ID" ] && [ "$RECOVERY_OK" -eq 1 ]; then RC=0; fi
if [ "$RECOVERY_OK" -eq 0 ]; then
  NOTE="$HOME/sec2-recuperacion-$RUN_ID.txt"
  printf 'La limpieza del run %s NO se pudo verificar.\nReanudar: cd %s && bash sec2-mac-run.sh %s --recover %s\nInforme: %s\n' "$RUN_ID" "$REPO" "$SHA" "$RUN_ID" "$REPORT" | tee "$NOTE"
  RC=1
fi

echo "Informe redactado: $REPORT (exit=$RC; 0 = escenarios PASS y limpieza verificada)"
unset SB_SERVICE SB_ANON VTOKEN IMAP_PASS
exit "$RC"
