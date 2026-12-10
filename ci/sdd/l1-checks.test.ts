import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

// SDD nivel L1 (se activa con el primer `archive` real, plan SDD-028 §12):
// ninguna spec vigente conserva el `Purpose` provisional que crea `archive` y
// ningún change archivado tiene tareas sin completar. El mismo control de tareas
// lo ejecuta `openspec validate --archived` en el workflow Specs.
const SPECS_DIR = "openspec/specs";
const ARCHIVE_DIR = "openspec/changes/archive";
const PROVISIONAL = /\bTBD\b|created by archiving|provisional|pendiente de redactar/i;

function purposeOf(markdown: string): string {
  const match = /^## Purpose\s*\n([\s\S]*?)(?=^## )/m.exec(markdown);
  return (match?.[1] ?? "").trim();
}

describe("SDD L1: Purpose de las specs vigentes", () => {
  const specs = readdirSync(SPECS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);

  it("hay specs vigentes que comprobar", () => {
    assert.ok(specs.length >= 1);
  });

  for (const name of specs) {
    it(`${name}: Purpose redactado, no provisional`, () => {
      const file = path.join(SPECS_DIR, name, "spec.md");
      assert.ok(existsSync(file), `${file} no existe`);
      const purpose = purposeOf(readFileSync(file, "utf8"));
      assert.ok(purpose.length >= 50, `${name}: Purpose de ${purpose.length} caracteres (mínimo 50)`);
      assert.ok(!PROVISIONAL.test(purpose), `${name}: Purpose provisional`);
    });
  }
});

describe("SDD L1: changes archivados con tareas completas", () => {
  const archived = existsSync(ARCHIVE_DIR)
    ? readdirSync(ARCHIVE_DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
    : [];

  it("existe al menos un change archivado", () => {
    assert.ok(archived.length >= 1);
  });

  for (const name of archived) {
    const tasks = path.join(ARCHIVE_DIR, name, "tasks.md");
    if (!existsSync(tasks)) continue;
    it(`${name}: sin tareas pendientes`, () => {
      const pending = readFileSync(tasks, "utf8")
        .split("\n")
        .filter((line) => /^\s*- \[ \]/.test(line));
      assert.deepEqual(pending, []);
    });
  }
});
