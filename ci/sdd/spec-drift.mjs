// SDD L0 — deriva de las skills generadas por OpenSpec.
// `openspec update --dry-run --json` lista lo que `update` escribiría. Solo
// cuentan las rutas dentro del repositorio: la configuración global del usuario
// (~/.config/openspec/…) no forma parte de lo versionado y se ignora.
import { spawnSync } from "node:child_process";
import path from "node:path";

const root = process.cwd();
const bin = path.join(root, "node_modules", ".bin", "openspec");
const run = spawnSync(bin, ["update", "--dry-run", "--json"], {
  cwd: root,
  encoding: "utf8",
  env: { ...process.env, OPENSPEC_NO_UPDATE_CHECK: "1", OPENSPEC_TELEMETRY: "0" },
});

if (run.status !== 0) {
  console.error(run.stdout, run.stderr);
  console.error(`spec:drift: openspec update --dry-run falló (exit ${run.status}).`);
  process.exit(1);
}

let report;
try {
  report = JSON.parse(run.stdout);
} catch {
  console.error(run.stdout);
  console.error("spec:drift: la salida de openspec no es JSON.");
  process.exit(1);
}

const inRepo = (p) => {
  if (typeof p !== "string" || p.startsWith("~")) return false;
  const abs = path.resolve(root, p);
  return abs === root || abs.startsWith(root + path.sep);
};

const drift = (report.changes ?? []).filter((c) => inRepo(c.path));
const failures = report.failures ?? [];

for (const c of drift) console.error(`spec:drift: ${c.action} ${c.path}`);
for (const f of failures) console.error(`spec:drift: fallo ${JSON.stringify(f)}`);

if (drift.length > 0 || failures.length > 0) {
  console.error("spec:drift: las skills generadas no coinciden con OpenSpec 2.2.0. Ejecuta `npx openspec update` y revisa el diff.");
  process.exit(1);
}

const ignored = (report.changes ?? []).length - drift.length;
console.log(`spec:drift: sin deriva en el repositorio (${ignored} cambio(s) fuera del repo ignorados).`);
