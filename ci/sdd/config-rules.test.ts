import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

// En YAML, ` #` dentro de un escalar sin comillas abre un comentario y el resto
// de la regla se pierde en silencio (defecto de `## Why`, SDD-034). Las reglas
// de openspec/config.yaml que contengan ` #` deben ir entre comillas.
const lines = readFileSync("openspec/config.yaml", "utf8").split("\n");
const rulesStart = lines.findIndex((line) => line === "rules:");
const rulesEnd = lines.findIndex(
  (line, index) => index > rulesStart && /^\S/.test(line)
);
const ruleItems = lines
  .slice(rulesStart + 1, rulesEnd === -1 ? undefined : rulesEnd)
  .filter((line) => /^\s+- /.test(line));

describe("openspec/config.yaml rules", () => {
  it("finds the rules block", () => {
    assert.ok(rulesStart >= 0);
    assert.ok(ruleItems.length >= 10, `only ${ruleItems.length} rule items`);
  });

  it("never lets a ' #' truncate an unquoted rule", () => {
    const truncated = ruleItems.filter((line) => {
      const value = line.replace(/^\s+- /, "");
      return !/^["']/.test(value) && / #/.test(value);
    });
    assert.deepEqual(truncated, []);
  });
});
