/**
 * SEC-2 · validación HTTP de invitaciones en Staging. Una sola ejecución:
 * aprovisiona → autentica → prueba → limpia, con todas las credenciales en memoria.
 *
 *   SEC2_RUN_AUTHORIZED_BY=<quién> npx tsx e2e/staging/sec2-invitations.ts
 *
 * Entorno (secrets del entorno protegido `staging`, o shell local; nada se imprime):
 *   SEC2_SUPABASE_URL, SEC2_SERVICE_ROLE_KEY, SEC2_ANON_KEY  Staging (guard.ts lo exige)
 *   SEC2_CANDIDATE_URL        host INMUTABLE del deployment (https://copyflow-<id>-<team>.vercel.app)
 *   SEC2_BRANCH_URL           alias de rama (VERCEL_BRANCH_URL) que irá en los enlaces del correo
 *   SEC2_EXPECTED_SHA         SHA autorizado
 *   SEC2_VERCEL_PROJECT_ID    id del proyecto Vercel de Copyflow
 *   SEC2_VERCEL_CLI_SCOPE     slug del equipo: consulta Vercel con `vercel api` y la sesión del CLI (preferente)
 *   VERCEL_TOKEN              alternativa sin CLI: token (+ VERCEL_TEAM_ID opcional)
 *   Recuperación tras una interrupción: SEC2_CLEANUP_RUN=<id de 8 hex impreso al inicio>
 *   VERCEL_AUTOMATION_BYPASS_SECRET   solo se envía al host candidato verificado
 *   SEC2_MAIL_BASE            buzón de pruebas, p. ej. pruebas@dominio.tld
 *   SEC2_IMAP_HOST/USER/PASS  lectura del buzón (opcional; si falta, el enlace de cada
 *                             correo se pide por TTY sin eco. Nunca por argumentos)
 *
 * Privilegios: la API admin de Auth solo aprovisiona y limpia (usuarios), el RPC de
 * aprovisionamiento interno crea tenants desechables, y UN ajuste de caducidad sobre la
 * invitación propia del escenario S8 (no hay otra vía HTTP para adelantar 7 días).
 * Todo lo demás son recorridos HTTP contra el candidato. No toca las cuentas E2E.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";
import { classifySupabaseHost, StagingGuardError } from "./guard";
import { requireSyntheticEmail, runId } from "./synthetic";
import { imapClient, imapPreflight } from "./sec2-imap";
import { findInvitationMail } from "./sec2-mail";

type Env = Record<string, string | undefined>;
const env: Env = process.env;
const need = (k: string) => {
  const v = env[k]?.trim();
  if (!v) throw new Error(`missing_env:${k}`);
  return v;
};

// ---------- redacción: ningún secreto, token, contraseña ni URL completa sale por consola ----------
const secrets = new Set<string>();
const remember = (v: string | undefined) => { if (v && v.length >= 6) secrets.add(v); return v ?? ""; };
const scrub = (text: string) => {
  let out = text.replace(/https?:\/\/[^\s"')]+/g, (u) => { try { return `<url ${new URL(u).host}>`; } catch { return "<url>"; } });
  for (const s of secrets) out = out.split(s).join("[REDACTED]").split(encodeURIComponent(s)).join("[REDACTED]");
  return out;
};
const results: { id: string; ok: boolean; evidence: string }[] = [];
const say = (m: string) => console.log(scrub(m));
function record(id: string, ok: boolean, evidence: string) { results.push({ id, ok, evidence: scrub(evidence) }); say(`${ok ? "PASS" : "FAIL"} ${id} — ${evidence}`); }

// ---------- aislamiento: Supabase, identidad del despliegue, conexión efectiva ----------
type Candidate = { origin: string; host: string; branchOrigin: string; branchHost: string; allowed: Set<string> };
const bareHttps = (name: string, raw: string) => {
  const u = new URL(raw);
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.pathname !== "/" || u.search || u.hash) throw new StagingGuardError(`${name} must be a bare https origin`);
  return u;
};
async function vercel(path: string): Promise<Record<string, unknown>> {
  // Modo CLI (preferente, SDD-019): `vercel api` con la sesión existente del CLI; no hay token en este proceso.
  const cliScope = env.SEC2_VERCEL_CLI_SCOPE?.trim();
  if (cliScope) {
    const { execFile } = await import("node:child_process");
    const out = await new Promise<string>((resolve, reject) =>
      execFile("npx", ["--yes", `vercel@${env.SEC2_VERCEL_CLI_VERSION?.trim() || "68.0.0"}`, "api", path, "--scope", cliScope, "--raw"], { maxBuffer: 8 * 1024 * 1024, timeout: 120_000 }, (e, stdout) => (e ? reject(e) : resolve(stdout))).on("error", reject),
    ).catch(() => { throw new StagingGuardError(`vercel api (CLI) ${path.split("?")[0].replace(/\/[^/]*$/, "/…")} failed`); });
    try { return JSON.parse(out) as Record<string, unknown>; } catch { throw new StagingGuardError("vercel api (CLI) returned a non-JSON response"); }
  }
  const team = env.VERCEL_TEAM_ID?.trim();
  const res = await fetch(`https://api.vercel.com${path}${team ? `${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(team)}` : ""}`, {
    headers: { authorization: `Bearer ${remember(need("VERCEL_TOKEN"))}` }, redirect: "error",
  });
  if (!res.ok) throw new StagingGuardError(`vercel api ${path.split("?")[0].replace(/\/[^/]*$/, "/…")} → ${res.status}`);
  return (await res.json()) as Record<string, unknown>;
}
async function guardTargets(): Promise<{ supabaseUrl: string; candidate: Candidate }> {
  const sb = bareHttps("SEC2_SUPABASE_URL", need("SEC2_SUPABASE_URL"));
  if (classifySupabaseHost(sb.hostname) !== "staging") throw new StagingGuardError("SEC2_SUPABASE_URL is not the Staging project");
  for (const k of ["NEXT_PUBLIC_SUPABASE_URL", "SUPABASE_URL"]) {
    const v = env[k]?.trim();
    if (v && v.replace(/\/$/, "") !== sb.origin) throw new StagingGuardError(`${k} disagrees with SEC2_SUPABASE_URL`);
  }
  if (env.VERCEL_ENV === "production") throw new StagingGuardError("refusing to run with VERCEL_ENV=production");
  need("SEC2_RUN_AUTHORIZED_BY");

  const cand = bareHttps("SEC2_CANDIDATE_URL", need("SEC2_CANDIDATE_URL"));
  const branch = bareHttps("SEC2_BRANCH_URL", need("SEC2_BRANCH_URL"));
  const host = cand.hostname.toLowerCase(), branchHost = branch.hostname.toLowerCase();
  if (host === branchHost) throw new StagingGuardError("candidate (immutable) and branch hosts must be different aliases");
  // 1 · el despliegue inmutable: proyecto, SHA, estado, no Production
  const dep = (await vercel(`/v13/deployments/${host}`)) as { id?: string; projectId?: string; target?: string | null; readyState?: string; meta?: { githubCommitSha?: string; githubCommitRef?: string } };
  const projectId = need("SEC2_VERCEL_PROJECT_ID");
  if (!dep.id || dep.projectId !== projectId) throw new StagingGuardError("deployment does not belong to the Copyflow project");
  const proj = (await vercel(`/v9/projects/${projectId}`)) as { name?: string };
  if (proj.name !== "copyflow") throw new StagingGuardError("Vercel project is not Copyflow");
  if (dep.target === "production") throw new StagingGuardError("candidate is a Production deployment");
  if (dep.readyState !== "READY") throw new StagingGuardError(`candidate not READY (${dep.readyState})`);
  if (dep.meta?.githubCommitSha !== need("SEC2_EXPECTED_SHA")) throw new StagingGuardError("candidate SHA differs from the authorized SHA");
  // 2 · el alias de rama apunta exactamente a ese deployment
  const alias = (await vercel(`/v4/aliases/${branchHost}`)) as { deploymentId?: string; projectId?: string };
  if (alias.deploymentId !== dep.id || alias.projectId !== projectId) throw new StagingGuardError("branch alias does not point to the authorized deployment");
  const candidate: Candidate = { origin: cand.origin, host, branchOrigin: branch.origin, branchHost, allowed: new Set([host, branchHost]) };
  // 3 · conexión efectiva del código desplegado: hosts de Supabase servidos en su bundle público
  const page = await new Actor("probe", candidate).req("/auth/login");
  const srcs = [...page.text.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).slice(0, 60);
  const refs = new Set<string>();
  for (const m of page.text.matchAll(/([a-z0-9]{20})\.supabase\.co/g)) refs.add(m[1]);
  for (const src of srcs) { const r = await new Actor("probe", candidate).req(src); for (const m of r.text.matchAll(/([a-z0-9]{20})\.supabase\.co/g)) refs.add(m[1]); }
  const kinds = [...refs].map((r) => classifySupabaseHost(`${r}.supabase.co`));
  if (!refs.size || kinds.some((k) => k !== "staging")) throw new StagingGuardError(`deployed code is not connected only to Staging Supabase (${refs.size} refs; kinds=${[...new Set(kinds)].join(",")})`);
  if (!kinds.includes("staging") || [...refs].some((r) => `${r}.supabase.co` !== sb.hostname)) throw new StagingGuardError("deployed Supabase project differs from SEC2_SUPABASE_URL");
  return { supabaseUrl: sb.origin, candidate };
}

// ---------- HTTP: solo al candidato, redirecciones manuales, bypass solo en el candidato ----------
class Actor {
  private jar = new Map<string, Map<string, string>>(); // host → cookies; nunca se cruzan hosts
  constructor(readonly name: string, readonly cand: Candidate) {}
  cookies(host = this.cand.branchHost) { if (!this.jar.has(host)) this.jar.set(host, new Map()); return this.jar.get(host)!; }
  async req(pathOrUrl: string, init: { method?: string; json?: unknown } = {}) {
    let url = new URL(pathOrUrl, this.cand.branchOrigin);
    const hops: string[] = [];
    for (let i = 0; i < 6; i++) {
      if (url.protocol !== "https:" || url.username || url.password || url.port || !this.cand.allowed.has(url.host)) throw new Error(`blocked_hop:${url.protocol}//${url.host}`);
      const headers: Record<string, string> = { "x-vercel-protection-bypass": remember(need("VERCEL_AUTOMATION_BYPASS_SECRET")) };
      if (init.json !== undefined) headers["content-type"] = "application/json";
      const jar = this.cookies(url.host);
      if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await fetch(url, { method: init.method ?? "GET", headers, body: init.json !== undefined ? JSON.stringify(init.json) : undefined, redirect: "manual" });
      for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"); const eq = kv.indexOf("="); jar.set(kv.slice(0, eq), kv.slice(eq + 1)); }
      const loc = res.headers.get("location");
      hops.push(`${res.status}`);
      if (loc && res.status >= 300 && res.status < 400) { url = new URL(loc, url); init = { method: "GET" }; continue; }
      const text = await res.text();
      if (url.pathname.startsWith("/api/")) apiBodies.push(text);
      let body: Record<string, unknown> = {};
      try { body = JSON.parse(text); } catch { /* html */ }
      return { status: res.status, body, text, hops, finalUrl: url };
    }
    throw new Error("too_many_redirects");
  }
}
const apiBodies: string[] = [];
// Ejecución focalizada S7–S10 (SDD-024): service_role no tiene UPDATE sobre tenant_invitations (ACL idéntica en Production), así que la
// invitación caducada de S7 se prepara en Staging con SQL administrativo ANTES de la ejecución. El token es una constante pública y la
// invitación nace ya caducada (inservible por construcción); se elimina junto con su tenant al terminar.
const S7_PRESTAGED_TOKEN = createHash("sha256").update("gestcopy-sec2-s7-expired-invitation-v1").digest("hex");
const S7_PRESTAGED_EMAIL = requireSyntheticEmail("e2e-sec2s7-expired@example.com");
const noTokenIn = (r: { text: string }, tokens: Iterable<string>) => { for (const t of tokens) if (t && r.text.includes(t)) return false; return true; };

// ---------- correo real ----------
const readHidden = (label: string) => new Promise<string>((resolve, reject) => {
  if (!process.stdin.isTTY) return reject(new Error("no_mail_source: set SEC2_IMAP_* or run in a TTY"));
  process.stdout.write(`${label}: `);
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding("utf8");
  let buf = "";
  const onData = (ch: string) => {
    if (ch === "\r" || ch === "\n") { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off("data", onData); process.stdout.write("\n"); resolve(buf.trim()); }
    else if (ch === "\u0003") process.exit(130);
    else buf += ch;
  };
  process.stdin.on("data", onData);
});
async function mailLink(to: string, since: Date): Promise<{ link: URL; from: string }> {
  if (env.SEC2_IMAP_HOST) {
    const c = imapClient({ host: need("SEC2_IMAP_HOST"), user: need("SEC2_IMAP_USER"), pass: remember(need("SEC2_IMAP_PASS")), toolsDir: env.SEC2_TOOLS_DIR });
    await c.connect();
    try {
      const lock = await c.getMailboxLock("INBOX");
      try {
        const found = await findInvitationMail(c, { to, since, expectedFrom: env.SEC2_EXPECTED_FROM, progress: say });
        return { link: new URL(found.link), from: found.from };
      } finally { lock.release(); }
    } finally { await c.logout().catch(() => undefined); }
  }
  const raw = await readHidden(`Enlace del correo recibido en ${to.replace(/^[^+@]*/, "…")}`);
  remember(raw); return { link: new URL(raw), from: "(manual)" };
}

// ---------- sesión: cookie de @supabase/ssr ----------
async function login(actor: Actor, supabaseUrl: string, anon: string, email: string, password: string, tenantSlug: string) {
  const sb = createClient(supabaseUrl, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`login_failed:${error?.status ?? "?"}`);
  remember(data.session.access_token); remember(data.session.refresh_token);
  const ref = new URL(supabaseUrl).hostname.split(".")[0];
  const value = "base64-" + Buffer.from(JSON.stringify(data.session)).toString("base64url");
  const name = `sb-${ref}-auth-token`;
  const jar = actor.cookies();
  if (value.length <= 3180) jar.set(name, value);
  else for (let i = 0; i * 3180 < value.length; i++) jar.set(`${name}.${i}`, value.slice(i * 3180, (i + 1) * 3180));
  const r = await actor.req(`/?tenant=${encodeURIComponent(tenantSlug)}`);
  if (!jar.has("gc_preview_tenant")) throw new Error(`tenant_cookie_not_set:${r.status}`);
  return data.user?.id;
}

// ---------- limpieza: idempotente, solo recursos de esta ejecución, recuperable por id de ejecución ----------
type Admin = SupabaseClient;
/** Causa real de un fallo del SDK (nombre, estado, código, mensaje y código de red como ENOTFOUND/CERT_*). Sin secretos: pasa por scrub. */
const sbDetail = (e: unknown): string => {
  const x = e as { name?: string; status?: number; code?: string; message?: string; cause?: { code?: string; message?: string }; originalError?: { cause?: { code?: string; message?: string } } } | null;
  const c = x?.cause ?? x?.originalError?.cause;
  return scrub([x?.name, x?.status, x?.code, x?.message, c?.code, c?.message].filter((v) => v !== undefined && v !== "").join("|").slice(0, 240));
};
/** Preflight real de Supabase antes de crear nada: REST (service role, lectura) y Auth (health + admin listUsers, lectura). */
async function supabasePreflight(admin: SupabaseClient, supabaseUrl: string, anon: string) {
  const t = await admin.from("tenants").select("id").limit(1);
  if (t.error) throw new Error(`preflight_rest:${sbDetail(t.error)}`);
  const u = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (u.error) throw new Error(`preflight_auth_admin:${sbDetail(u.error)}`);
  const h = await fetch(`${supabaseUrl}/auth/v1/health`, { headers: { apikey: anon } }).catch((e: unknown) => { throw new Error(`preflight_auth_health:${sbDetail(e)}`); });
  if (!h.ok) throw new Error(`preflight_auth_health:HTTP ${h.status}`);
}
type Owned = { users: Set<string>; emails: Set<string>; tenants: Set<string>; slugs: Set<string> };
async function cleanup(admin: Admin, owned: Owned): Promise<string[]> {
  const left: string[] = [];
  // 1 · tenants por id y por slug exacto de la ejecución (el RPC pudo fallar tras crear la fila)
  const { data: bySlug, error: slugErr } = await admin.from("tenants").select("id,slug").in("slug", [...owned.slugs]);
  if (slugErr) left.push(`read_error:tenants:${sbDetail(slugErr)}`);
  for (const t of bySlug ?? []) owned.tenants.add(t.id as string);
  for (const id of owned.tenants) { const { error } = await admin.from("tenants").delete().eq("id", id); if (error) left.push(`tenant:${id}`); }
  // 2 · usuarios: se RECOGEN primero (lectura completa) y después se borran; solo ids registrados o emails exactos de la ejecución
  const found = new Set(owned.users);
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) { left.push(`read_error:listUsers:${sbDetail(error)}`); break; }
    for (const u of data.users) if (u.email && owned.emails.has(u.email.toLowerCase())) found.add(u.id);
    if (data.users.length < 200) break;
  }
  for (const id of found) { const { error } = await admin.auth.admin.deleteUser(id); if (error && error.status !== 404) left.push(`user:${id}`); }
  // 3 · verificación final: un error de lectura es un fallo, nunca «sin residuos»
  const { data: t2, error: te } = await admin.from("tenants").select("id").in("slug", [...owned.slugs]);
  if (te) left.push(`read_error:verify_tenants:${sbDetail(te)}`); else for (const t of t2 ?? []) left.push(`tenant:${t.id as string}`);
  for (const id of found) {
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (error && error.status !== 404) left.push(`read_error:verify_user:${id}`); else if (data?.user) left.push(`user:${id}`);
  }
  return left;
}
const ownedFor = (short: string, mlocal: string, mdomain: string): Owned => {
  const emails = new Set<string>([`e2e-sec2a-${short}@example.com`, `e2e-sec2b-${short}@example.com`]);
  for (const tag of ["a", "existing", "exp", "rev", "iso"]) emails.add(`${mlocal}+sec2-${tag}-${short}@${mdomain}`);
  return { users: new Set(), emails, tenants: new Set(), slugs: new Set([`sec2-${short}a`, `sec2-${short}b`]) };
};

// ---------- ejecución ----------
async function main() {
  const [mlocal, mdomain] = need("SEC2_MAIL_BASE").toLowerCase().split("@");
  const recover = env.SEC2_CLEANUP_RUN?.trim();
  const admin: Admin = createClient(need("SEC2_SUPABASE_URL"), remember(need("SEC2_SERVICE_ROLE_KEY")), { auth: { persistSession: false, autoRefreshToken: false } });
  if (recover) { // recuperación segura: no necesita candidato, solo Staging y el id de ejecución
    if (!/^[0-9a-f]{8}$/.test(recover)) throw new Error("invalid_run_id");
    if (classifySupabaseHost(new URL(need("SEC2_SUPABASE_URL")).hostname) !== "staging") throw new StagingGuardError("SEC2_SUPABASE_URL is not the Staging project");
    const left = await cleanup(admin, ownedFor(recover, mlocal, mdomain));
    record("CLEAN recuperación", left.length === 0, left.length ? `restos: ${left.join(",")}` : `run ${recover} sin residuos`);
    process.exitCode = left.length ? 1 : 0; return;
  }
  const { supabaseUrl, candidate } = await guardTargets();
  await supabasePreflight(admin, supabaseUrl, need("SEC2_ANON_KEY"));
  say("preflight Supabase (REST y Auth) OK");
  if (env.SEC2_IMAP_HOST) { // carga y autenticación IMAP ANTES de aprovisionar nada
    await imapPreflight({ host: need("SEC2_IMAP_HOST"), user: need("SEC2_IMAP_USER"), pass: remember(need("SEC2_IMAP_PASS")), toolsDir: env.SEC2_TOOLS_DIR }).catch((e: unknown) => { throw new Error(scrub(e instanceof Error ? e.message : "imap_preflight")); });
    say("preflight IMAP (carga, TLS, autenticación, INBOX) OK");
  }
  const run = `${runId()}-${randomBytes(4).toString("hex")}`;
  const short = createHash("sha256").update(run).digest("hex").slice(0, 8);
  const owned = ownedFor(short, mlocal, mdomain);
  let interrupted = false;
  for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => { interrupted = true; void cleanup(admin, owned).then((l) => { say(`INTERRUPTED: limpieza ${l.length ? `con restos ${l.join(",")}` : "completa"} (run ${short})`); process.exit(130); }); });
  say(`run ${short} (recuperación: SEC2_CLEANUP_RUN=${short})`);
  const anon = need("SEC2_ANON_KEY");
  if (env.SEC2_FOCUS && env.SEC2_FOCUS !== "s7-s10") throw new Error("invalid_SEC2_FOCUS");
  const focus = env.SEC2_FOCUS === "s7-s10";
  if (focus) { // la invitación caducada debe existir ANTES de crear nada: si no, se aborta sin recursos
    const probe = await new Actor("probe", candidate).req("/api/invitations/preview", { method: "POST", json: { token: S7_PRESTAGED_TOKEN } });
    if (probe.body.status !== "expired") throw new Error(`s7_prestage_not_ready:${String(probe.body.status ?? probe.status)}`);
    say("preparación de S7 verificada (invitación caducada presente en Staging)");
  }
  const mailbox = (tag: string) => {
    const e = `${mlocal}+sec2-${tag}-${short}@${mdomain}`;
    if (!owned.emails.has(e)) throw new StagingGuardError("mailbox outside the run allow-list");
    return e;
  };
  const tokens = new Set<string>();
  const newPassword = () => remember(randomBytes(24).toString("base64url"));
  const mkUser = async (email: string, password: string) => {
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { sec2_run: short } });
    if (error || !data.user) throw new Error(`createUser:${error ? sbDetail(error) : "sin usuario"}`);
    owned.users.add(data.user.id); return data.user.id;
  };
  const ENTRY = (slug: string) => `${candidate.branchOrigin}/?tenant=${slug}`;
  try {
    // 1 · identidades y tenants desechables (propiedad exclusiva de esta ejecución)
    const pwA = newPassword(), pwB = newPassword(), pwExisting = newPassword(), pwAttacker = newPassword();
    const emailA = requireSyntheticEmail(`e2e-sec2a-${short}@example.com`), emailB = requireSyntheticEmail(`e2e-sec2b-${short}@example.com`);
    const [slugA, slugB] = [`sec2-${short}a`, `sec2-${short}b`];
    const uidA = await mkUser(emailA, pwA), uidB = await mkUser(emailB, pwB);
    const existingEmail = mailbox("existing"); await mkUser(existingEmail, pwExisting);
    for (const [uid, slug, name] of [[uidA, slugA, `SEC2 ${short} A`], [uidB, slugB, `SEC2 ${short} B`]] as const) {
      const { data, error } = await admin.rpc("create_internal_organization_v1", { p_user_id: uid, p_name: name, p_slug: slug, p_timezone: "Europe/Madrid" });
      const tid = (data as { tenant_id?: unknown } | null)?.tenant_id;
      if (typeof tid === "string") owned.tenants.add(tid); // se registra al instante; si la forma cambia, cleanup resuelve por slug exacto
      if (error || typeof tid !== "string") throw new Error(`provision_tenant:${error?.code ?? "unexpected_return_shape"}`);
    }
    say(`aprovisionado: ${owned.users.size} usuarios, ${owned.tenants.size} tenants`);

    const opA = new Actor("opA", candidate), opB = new Actor("opB", candidate), anonymous = new Actor("anon", candidate);
    await login(opA, supabaseUrl, anon, emailA, pwA, slugA);
    await login(opB, supabaseUrl, anon, emailB, pwB, slugB);
    // ISO: prueba funcional de que el servidor del candidato usa Supabase Staging. Un tenant creado
    // solo en Staging, con un JWT de Staging, solo puede resolverse si el servidor consulta Staging;
    // si apuntara a Production, la sesión sería rechazada y el tenant no existiría. Se ejecuta ANTES de
    // cualquier invitación y aborta la ejecución si falla.
    const isoCtx = await opA.req("/api/context");
    const isoOk = isoCtx.status === 200 && (isoCtx.body.tenant as { slug?: string } | undefined)?.slug === slugA && (isoCtx.body.membership as { role?: string } | undefined)?.role === "owner";
    record("ISO servidor candidato ↔ Staging", isoOk, `GET /api/context con JWT de Staging → ${isoCtx.status}; tenant exclusivo de Staging ${slugA} resuelto con rol owner`);
    if (!isoOk) throw new Error("candidate_not_isolated_abort");
    const sbc = () => createClient(supabaseUrl, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const preview = (a: Actor, token: string) => a.req("/api/invitations/preview", { method: "POST", json: { token: (tokens.add(token), token) } });
    const invite = async (tag: string) => {
      const since = new Date(Date.now() - 2000);
      const email = mailbox(tag);
      const r = await opA.req("/api/team/invitations", { method: "POST", json: { email, role: "staff", name: `SEC2 ${tag}` } });
      const inv = (r.body.invitation ?? r.body) as { id?: string };
      return { r, email, since, id: inv.id as string };
    };
    // El enlace real se valida ANTES de usarlo; si es incorrecto se aborta el recorrido (no se reconstruye).
    const linkFor = async (email: string, since: Date, slug: string) => {
      const { link, from } = await mailLink(email, since);
      const token = link.searchParams.get("token") ?? ""; remember(token); tokens.add(token);
      const bad = [
        link.protocol !== "https:" && "protocol", (link.username || link.password) && "credentials", link.port && "port",
        link.host !== candidate.branchHost && "host", link.pathname !== "/invitations/accept" && "path",
        link.searchParams.get("tenant") !== slug && "tenant", !token && "token",
      ].filter(Boolean);
      if (bad.length) { record("ABORT enlace incorrecto", false, `el enlace recibido no es válido (${bad.join(",")}); no se reconstruye ni se navega`); throw new Error("bad_link_abort"); }
      return { link, token, from };
    };

    if (!focus) { // S1–S6: evidencia ya obtenida en la ejecución completa 670f800c; la ejecución focalizada no las repite
    // S1 emisión · S2 entrega · S3 enlace real (runbook 1 y 4)
    const i1 = await invite("a");
    record("S1 emisión HTTP", [200, 201].includes(i1.r.status) && !!i1.id && noTokenIn(i1.r, tokens), `POST /api/team/invitations → ${i1.r.status}; sin token en la respuesta`);
    const m1 = await linkFor(i1.email, i1.since, slugA);
    record("S2 entrega de correo", !!m1.token && !!m1.from, `correo real recibido; enlace con origen autorizado (alias de rama), ruta y tenant ${slugA}`);
    const nav = await anonymous.req(m1.link.toString()); // el enlace real validado, tal cual
    const stillValid1 = await preview(anonymous, m1.token);
    record("S3a enlace real: navegación y tenant", nav.status === 200 && nav.finalUrl.host === candidate.branchHost && nav.finalUrl.pathname.startsWith("/invitations/accept"), `GET enlace real → ${nav.hops.join(">")} en el origen autorizado`);
    record("S3b token válido tras la navegación", stillValid1.body.status === "pending" && stillValid1.body.requires_login === false && (stillValid1.body.tenant as { slug?: string } | null)?.slug === slugA, `preview tras navegar: pending, requires_login=false, tenant ${slugA}`);
    record("S3c endpoint preview (independiente del enlace)", stillValid1.status === 200 && noTokenIn(stillValid1, tokens), "POST /api/invitations/preview → 200, sin eco del token");

    // S4 reenvío, cooldown y rotación (runbook 2 y 3)
    const rs1 = await opA.req(`/api/team/invitations/${i1.id}/resend`, { method: "POST" });
    record("S4a cooldown", rs1.status === 429, `reenvío inmediato → ${rs1.status}`);
    await new Promise((r) => setTimeout(r, 62_000));
    const since2 = new Date(Date.now() - 2000);
    const rs2 = await opA.req(`/api/team/invitations/${i1.id}/resend`, { method: "POST" });
    const m2 = await linkFor(i1.email, since2, slugA);
    const oldTok = await preview(anonymous, m1.token), newTok = await preview(anonymous, m2.token);
    record("S4b reenvío y rotación", [200, 201].includes(rs2.status) && noTokenIn(rs2, tokens) && m2.token !== m1.token && oldTok.body.status !== "pending" && newTok.body.status === "pending", `reenvío → ${rs2.status}; enlace antiguo → ${String(oldTok.body.status)}; nuevo → pending`);

    // S5 aceptación, sesión, redirección y reutilización (runbook 5 y 6)
    const pwNew = newPassword();
    const su = await anonymous.req("/api/invitations/signup", { method: "POST", json: { token: m2.token, password: pwNew } });
    const hasSession = [...anonymous.cookies()].some(([k]) => k.startsWith("sb-"));
    const reuse = await preview(anonymous, m2.token);
    const su2 = await new Actor("anon2", candidate).req("/api/invitations/signup", { method: "POST", json: { token: m2.token, password: newPassword() } });
    record("S5a aceptación", su.status === 200 && noTokenIn(su, tokens) && hasSession, `signup → ${su.status}; sesión abierta en el origen autorizado`);
    record("S5b redirección posterior", su.body.tenant_origin === ENTRY(slugA), `tenant_origin = origen autorizado + ?tenant=${slugA} (nunca un host de Production)`);
    record("S5c reutilización", reuse.body.status === "accepted" && su2.status >= 400, `enlace reutilizado → ${String(reuse.body.status)}; signup repetido → ${su2.status}`);

    // S5d paso 5 del runbook: acceso autenticado al tenant, membresía y rol efectivo (sin privilegios)
    const accessOf = async (actor: Actor, slug: string) => { await actor.req(`/?tenant=${slug}`); const r = await actor.req("/api/context"); return { status: r.status, tenant: (r.body.tenant as { slug?: string } | undefined)?.slug, role: (r.body.membership as { role?: string; active?: boolean } | undefined)?.role, active: (r.body.membership as { active?: boolean } | undefined)?.active }; };
    const accA = await accessOf(anonymous, slugA);
    const accB = await accessOf(anonymous, slugB);
    record("S5d acceso, membresía y rol efectivo", accA.status === 200 && accA.tenant === slugA && accA.role === "staff" && accA.active === true && accB.status !== 200, `GET /api/context con sesión del invitado → ${accA.status}, tenant ${String(accA.tenant)}, rol ${String(accA.role)}, activa=${String(accA.active)}; mismo usuario sobre el tenant B → ${accB.status}`);

    // S6 cuenta existente: credenciales intactas (runbook 7 y 8)
    const i2 = await invite("existing"); const m3 = await linkFor(i2.email, i2.since, slugA);
    const pv = await preview(anonymous, m3.token);
    const hijack = await new Actor("anon3", candidate).req("/api/invitations/signup", { method: "POST", json: { token: m3.token, password: pwAttacker } });
    const orig = await sbc().auth.signInWithPassword({ email: existingEmail, password: pwExisting });
    const atk = await sbc().auth.signInWithPassword({ email: existingEmail, password: pwAttacker });
    record("S6a credenciales existentes intactas", pv.body.requires_login === true && hijack.status === 409 && !orig.error && !!atk.error, `requires_login=true; signup → ${hijack.status}; contraseña original sigue válida, la del atacante no`);
    const exA = new Actor("existing", candidate); await login(exA, supabaseUrl, anon, existingEmail, pwExisting, slugA);
    const acc = await exA.req("/api/invitations/accept", { method: "POST", json: { token: m3.token } });
    record("S6b aceptación con sesión y redirección", acc.status === 200 && noTokenIn(acc, tokens) && acc.body.tenant_origin === ENTRY(slugA), `POST /api/invitations/accept → ${acc.status}; tenant_origin autorizado`);

    const accEx = await accessOf(exA, slugA);
    record("S6c acceso y rol de la cuenta existente", accEx.status === 200 && accEx.tenant === slugA && accEx.role === "staff" && accEx.active === true, `GET /api/context tras aceptar → ${accEx.status}, tenant ${String(accEx.tenant)}, rol ${String(accEx.role)}`);
    } else say("S1–S6 omitidas (ejecución focalizada S7–S10; evidencia en la ejecución completa previa)");

    // S7 caducidad (runbook 9)
    if (focus) {
      // Invitación caducada preparada con SQL administrativo en Staging (ver S7_PRESTAGED_TOKEN). Se ejercita el mismo código del candidato:
      // preview y signup sobre un token real cuya caducidad es un estado de datos, no de código.
      const pe = await preview(anonymous, S7_PRESTAGED_TOKEN);
      const pwS7 = newPassword();
      const se = await new Actor("anon4", candidate).req("/api/invitations/signup", { method: "POST", json: { token: (tokens.add(S7_PRESTAGED_TOKEN), S7_PRESTAGED_TOKEN), password: pwS7 } });
      const created = await sbc().auth.signInWithPassword({ email: S7_PRESTAGED_EMAIL, password: pwS7 });
      record("S7 caducidad", pe.body.status === "expired" && se.status >= 400 && !!created.error && noTokenIn(se, tokens), `invitación caducada preparada en Staging: preview → ${String(pe.body.status)}; signup → ${se.status}; no se creó cuenta`);
    } else {
    const i3 = await invite("exp"); const m4 = await linkFor(i3.email, i3.since, slugA);
    const { error: expErr } = await admin.from("tenant_invitations").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", i3.id).eq("tenant_id", [...owned.tenants][0]);
    if (expErr) throw new Error(`expire_setup:${expErr.code ?? "?"}`);
    const pe = await preview(anonymous, m4.token);
    const se = await new Actor("anon4", candidate).req("/api/invitations/signup", { method: "POST", json: { token: m4.token, password: newPassword() } });
    record("S7 caducidad", pe.body.status === "expired" && se.status >= 400, `preview → ${String(pe.body.status)}; signup → ${se.status}`);
    }

    // S8 revocación (runbook 11)
    const i4 = await invite("rev"); const m5 = await linkFor(i4.email, i4.since, slugA);
    const rv = await opA.req(`/api/team/invitations/${i4.id}`, { method: "DELETE" });
    const pr = await preview(anonymous, m5.token);
    const sr = await new Actor("anon5", candidate).req("/api/invitations/signup", { method: "POST", json: { token: m5.token, password: newPassword() } });
    record("S8 revocación", [200, 204].includes(rv.status) && ["revoked", "cancelled"].includes(String(pr.body.status)) && sr.status >= 400, `DELETE → ${rv.status}; preview → ${String(pr.body.status)}; signup → ${sr.status}`);

    // S9 aislamiento entre tenants (runbook 10)
    const i5 = await invite("iso"); const m6 = await linkFor(i5.email, i5.since, slugA);
    const x1 = await opB.req(`/api/team/invitations/${i5.id}/resend`, { method: "POST" });
    const x2 = await opB.req(`/api/team/invitations/${i5.id}`, { method: "DELETE" });
    const still = await preview(anonymous, m6.token);
    record("S9 aislamiento entre tenants", [403, 404].includes(x1.status) && [403, 404].includes(x2.status) && still.body.status === "pending", `reenviar → ${x1.status}; revocar → ${x2.status}; la invitación de A sigue pending`);

    // S10 ausencia de exposición (transversal: runbook «sin token en respuestas»)
    const leaked = [...tokens].filter((t) => t && apiBodies.some((b) => b.includes(t))).length;
    record("S10 sin exposición de tokens", tokens.size >= (focus ? 3 : 6) && leaked === 0, `${tokens.size} tokens emitidos; ${apiBodies.length} respuestas /api/* revisadas; ${leaked} con token`);
  } catch (e) {
    record("RUN interrumpida", false, e instanceof Error ? e.message : "error");
  } finally {
    if (!interrupted) {
      let left: string[];
      try { left = await cleanup(admin, owned); } catch (e) { left = [`cleanup_error:${e instanceof Error ? e.message : "?"}`]; }
      record("CLEAN limpieza verificada", left.length === 0, left.length ? `restos: ${left.join(",")} · recuperar con SEC2_CLEANUP_RUN=${short}` : "tenants y usuarios de la ejecución eliminados y comprobados");
    }
  }
  say(`\nRESUMEN run ${short} · SHA ${need("SEC2_EXPECTED_SHA").slice(0, 7)} · ${results.filter((r) => r.ok).length}/${results.length} PASS`);
  process.exitCode = results.every((r) => r.ok) ? 0 : 1;
}
main().catch((e) => { say(`ERROR ${e instanceof Error ? e.constructor.name : "unknown"}: ${e instanceof Error ? e.message : ""}`); process.exitCode = 1; });
