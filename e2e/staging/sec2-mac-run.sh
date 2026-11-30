#!/usr/bin/env bash
# SEC-2 · lanzamiento único desde el terminal real del Mac mini (SDD-017/018).
#
#   cd <repo copyflow> && bash sec2-mac-run.sh <SHA_COMPLETO>                        # ejecución completa
#   cd <repo copyflow> && bash sec2-mac-run.sh <SHA_COMPLETO> --recover <ID_8_HEX>   # solo recuperación
#
# Worktree independiente en el SHA exacto → dependencias fijadas → credenciales reutilizadas →
# comprobaciones previas (Staging exacto, candidato posterior a las variables de Resend, bypass operativo) →
# ejecución completa → recuperación garantizada (antes de borrar el worktree) → informe redactado.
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
CHILD=""; RC=1; RUN_ID="$RECOVER_ID"
on_signal() { echo "Señal recibida: se detiene la ejecución y se recupera." | tee -a "$REPORT"; if [ -n "$CHILD" ]; then kill -TERM "$CHILD" 2>/dev/null || true; fi; }
trap on_signal INT TERM
cleanup_tree() { cd "$REPO" 2>/dev/null || true; git worktree remove --force "$TREE" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup_tree EXIT

echo "1/6 Worktree en el SHA exacto"
cd "$REPO"
if [ -n "$RECOVER_ID" ]; then
  # recuperación: basta con tener el SHA original (la rama remota puede haber avanzado)
  git cat-file -e "${SHA}^{commit}" 2>/dev/null || git fetch -q origin "$SHA" 2>/dev/null || git fetch -q origin "$BRANCH"
  git cat-file -e "${SHA}^{commit}" 2>/dev/null || { echo "ABORTA: no se puede obtener el commit $SHA"; exit 1; }
else
  git fetch -q origin "$BRANCH"
  [ "$(git rev-parse FETCH_HEAD)" = "$SHA" ] || { echo "ABORTA: la rama remota no está en $SHA"; exit 1; }
fi
git worktree add -q --detach "$TREE" "$SHA"
[ "$(git -C "$TREE" rev-parse HEAD)" = "$SHA" ]

echo "2/6 Dependencias (sin credenciales en el entorno)"
(cd "$TREE" && npm ci --ignore-scripts --no-audit --no-fund --loglevel=error)
mkdir -p "$TOOLS"
(cd "$TOOLS" && npm init -y >/dev/null && npm i "imapflow@${IMAPFLOW_VERSION}" --save-exact --ignore-scripts --no-audit --no-fund --loglevel=error)
GOT="$(node -e 'const l=require(process.argv[1]);process.stdout.write(l.packages["node_modules/imapflow"].integrity)' "$TOOLS/package-lock.json")"
[ "$GOT" = "$IMAPFLOW_INTEGRITY" ] || { echo "ABORTA: imapflow no coincide con la versión/integridad revisadas"; exit 1; }

echo "3/6 Credenciales (reutilizadas; sin eco)"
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
VTOKEN=""
for f in "$HOME/Library/Application Support/com.vercel.cli/auth.json" "$HOME/.local/share/com.vercel.cli/auth.json"; do
  if [ -f "$f" ]; then VTOKEN="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).token||"")' "$f")"; break; fi
done
[ -n "$VTOKEN" ] || { echo "ABORTA: Vercel CLI sin sesión (ejecuta 'vercel login')"; exit 1; }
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

if [ -z "$RECOVER_ID" ]; then
echo "4/6 Comprobaciones previas y ejecución"
cat > "$WORK/launch.mjs" <<'NODE'
import { spawn } from "node:child_process";
const { VTOKEN, PROJECT_ID, TEAM_ID, SHA, BRANCH, TREE } = process.env;
const api = async (p) => { const r = await fetch(`https://api.vercel.com${p}${p.includes("?") ? "&" : "?"}teamId=${TEAM_ID}`, { headers: { authorization: `Bearer ${VTOKEN}` } }); if (!r.ok) throw new Error(`vercel_api_${r.status} ${p.split("?")[0]}`); return r.json(); };
const fail = (m) => { console.log(`ABORTA (previo, sin crear nada): ${m}`); process.exit(3); };
const list = await api(`/v6/deployments?projectId=${PROJECT_ID}&sha=${SHA}&limit=20`);
const dep = (list.deployments ?? []).find((d) => d.state === "READY" && d.target !== "production" && d.meta?.githubCommitRef === BRANCH);
if (!dep) fail("no hay un deployment Preview READY de la rama en ese SHA (espera al build)");
const full = await api(`/v13/deployments/${dep.uid}`);
const alias = (full.alias ?? []).find((a) => a.includes("-git-fix-security-invitation-credentials-"));
if (!alias) fail("el deployment no tiene alias de rama");
// el candidato debe ser posterior a la última modificación de RESEND_API_KEY y EMAIL_FROM de esa rama
const envs = await api(`/v9/projects/${PROJECT_ID}/env?gitBranch=${encodeURIComponent(BRANCH)}`);
const mine = (envs.envs ?? []).filter((e) => ["RESEND_API_KEY", "EMAIL_FROM"].includes(e.key) && e.gitBranch === BRANCH && (e.target ?? []).includes("preview"));
if (mine.length !== 2) fail("faltan RESEND_API_KEY/EMAIL_FROM de la rama");
const lastEnv = Math.max(...mine.map((e) => e.updatedAt ?? e.createdAt));
if (!(dep.created > lastEnv)) fail(`el deployment (${new Date(dep.created).toISOString()}) no es posterior a las variables de Resend (${new Date(lastEnv).toISOString()}); hay que redesplegar la rama`);
// bypass disponible y operativo ANTES de ejecutar
const proj = await api(`/v9/projects/${PROJECT_ID}`);
const bypass = Object.entries(proj.protectionBypass ?? {}).find(([, v]) => v.scope === "automation-bypass")?.[0];
if (!bypass) fail("no hay secreto de bypass de automatización en el proyecto");
const probe = await fetch(`https://${dep.url}/auth/login`, { redirect: "manual", headers: { "x-vercel-protection-bypass": bypass } });
if (probe.status !== 200) fail(`el bypass no da acceso al candidato (HTTP ${probe.status})`);
// entorno mínimo para el script: solo lo necesario, nada heredado
const env = { PATH: process.env.PATH, HOME: process.env.HOME,
  SEC2_SUPABASE_URL: process.env.SB_URL, SEC2_SERVICE_ROLE_KEY: process.env.SB_SERVICE, SEC2_ANON_KEY: process.env.SB_ANON,
  SEC2_CANDIDATE_URL: `https://${dep.url}`, SEC2_BRANCH_URL: `https://${alias}`, SEC2_EXPECTED_SHA: SHA, SEC2_VERCEL_PROJECT_ID: PROJECT_ID,
  VERCEL_TOKEN: VTOKEN, VERCEL_TEAM_ID: TEAM_ID, VERCEL_AUTOMATION_BYPASS_SECRET: bypass,
  SEC2_MAIL_BASE: process.env.MAIL_BASE, SEC2_RUN_AUTHORIZED_BY: "Rubén Calvo (SDD-018)",
  ...(process.env.IMAP_PASS ? { SEC2_IMAP_HOST: "imap.gmail.com", SEC2_IMAP_USER: process.env.MAIL_BASE, SEC2_IMAP_PASS: process.env.IMAP_PASS, SEC2_TOOLS_DIR: process.env.TOOLS } : {}) };
console.log(`candidato ${dep.url.slice(0, 24)}… READY, posterior a las variables de Resend; bypass operativo`);
const child = spawn(`${TREE}/node_modules/.bin/tsx`, [`${TREE}/e2e/staging/sec2-invitations.ts`], { env, cwd: TREE, stdio: "inherit" });
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => child.kill("SIGTERM"));
child.on("exit", (c) => process.exit(c ?? 1));
NODE
FIFO="$WORK/out.fifo"; mkfifo "$FIFO"
tee -a "$REPORT" < "$FIFO" & TEE_PID=$!
set +e
SB_URL="$SB_URL" SB_ANON="$SB_ANON" SB_SERVICE="$SB_SERVICE" VTOKEN="$VTOKEN" PROJECT_ID="$PROJECT_ID" TEAM_ID="$TEAM_ID" \
SHA="$SHA" BRANCH="$BRANCH" MAIL_BASE="$MAIL_BASE" IMAP_PASS="$IMAP_PASS" TOOLS="$TOOLS" TREE="$TREE" \
  node "$WORK/launch.mjs" > "$FIFO" 2>&1 &
CHILD=$!
wait "$CHILD"; RC=$?
# si una señal interrumpió el wait, esperar a que el hijo termine su propia limpieza
while kill -0 "$CHILD" 2>/dev/null; do wait "$CHILD" 2>/dev/null; RC=$?; sleep 1; done
wait "$TEE_PID" 2>/dev/null   # el informe está completo antes de leerlo o redactarlo
set -e
RUN_ID="$(grep -oE 'SEC2_CLEANUP_RUN=[0-9a-f]{8}' "$REPORT" | head -1 | cut -d= -f2 || true)"
fi

echo "5/6 Recuperación de recursos sintéticos (antes de borrar el worktree)"
RECOVERY_OK=1
if [ -n "$RUN_ID" ] && { [ -n "$RECOVER_ID" ] || [ "$RC" -ne 0 ] || ! grep -q 'PASS CLEAN limpieza verificada' "$REPORT"; }; then
  set +e; run_recovery "$RUN_ID"; REC=${PIPESTATUS[0]}; set -e
  if [ "$REC" -ne 0 ] || ! grep -q 'PASS CLEAN recuperación' "$REPORT"; then RECOVERY_OK=0; fi
fi
if [ -z "$RECOVER_ID" ] && [ -z "$RUN_ID" ] && [ "$RC" -ne 0 ]; then
  if grep -q 'ABORTA (previo, sin crear nada)' "$REPORT"; then
    echo "Abortada en comprobaciones previas: no se creó ningún recurso." | tee -a "$REPORT"
  else
    echo "LIMPIEZA NO ACREDITADA: la ejecución falló sin identificador de recuperación. Revisar a mano tenants 'sec2-*' y usuarios 'e2e-sec2*' en Staging." | tee -a "$REPORT"
    printf 'LIMPIEZA NO ACREDITADA (sin id de ejecución). Informe: %s\n' "$REPORT" > "$HOME/sec2-recuperacion-sin-id-$STAMP.txt"
  fi
fi
redact_report
if [ -n "$RECOVER_ID" ] && [ "$RECOVERY_OK" -eq 1 ]; then RC=0; fi
if [ "$RECOVERY_OK" -eq 0 ]; then
  NOTE="$HOME/sec2-recuperacion-$RUN_ID.txt"
  printf 'La limpieza del run %s NO se pudo verificar.\nReanudar: cd %s && bash sec2-mac-run.sh %s --recover %s\nInforme: %s\n' "$RUN_ID" "$REPO" "$SHA" "$RUN_ID" "$REPORT" | tee "$NOTE"
  RC=1
fi

echo "6/6 Informe redactado: $REPORT (exit=$RC; 0 = escenarios PASS y limpieza verificada)"
unset SB_SERVICE SB_ANON VTOKEN IMAP_PASS
exit "$RC"
