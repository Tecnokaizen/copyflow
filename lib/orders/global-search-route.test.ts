import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import ts from "typescript";

import {
  buildClientSearchOrValue,
  buildGeneralOrClause,
  buildPriorityOrClause,
  GLOBAL_SEARCH_SELECT,
  type GlobalSearchRow,
} from "@/lib/orders/global-search";
import { canReadOperationalOverview } from "@/lib/orders/operational-access";
import * as globalSearch from "@/lib/orders/global-search";
import * as globalSearchQuery from "@/lib/orders/global-search-query";

const ROLES = ["owner", "admin", "manager", "staff", "viewer"] as const;

type Call = { read: string; method: string; args: unknown[] };
type Options = {
  denied?: 401 | 403 | 503;
  role?: string;
  p?: GlobalSearchRow[];
  g?: GlobalSearchRow[];
  exact?: GlobalSearchRow[];
  fail?: "p" | "g" | "exact";
};

const row = (id: string, reference: string, extra: Partial<GlobalSearchRow> = {}): GlobalSearchRow => ({
  id,
  reference,
  title: "Trabajo",
  due_at: null,
  created_at: "2026-11-01T10:00:00Z",
  archived_at: null,
  client: { name: "Cliente" },
  status: { name: "Nuevo" },
  store: { name: "Centro" },
  ...extra,
});
const many = (count: number, prefix: string, extra: Partial<GlobalSearchRow> = {}) =>
  Array.from({ length: count }, (_, i) => row(`${prefix}-${String(i).padStart(3, "0")}`, `X-${prefix}${i}`, {
    created_at: `2026-11-01T10:${String(i % 60).padStart(2, "0")}:00Z`,
    ...extra,
  }));

function harness(options: Options = {}) {
  const calls: Call[] = [];
  const events: string[] = [];
  const consoleOutput: unknown[][] = [];
  let reads = 0;
  const supabase = {
    from(table: string) {
      reads += 1;
      const mine: Call[] = [];
      const record = (method: string, args: unknown[]) => {
        const call = { read: String(reads), method, args };
        mine.push(call);
        calls.push(call);
      };
      events.push(`from:${table}`);
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "or", "filter", "order", "limit"]) {
        chain[method] = (...args: unknown[]) => {
          record(method, args);
          return chain;
        };
      }
      chain.then = (resolve: (value: unknown) => unknown) => {
        const selected = String(mine.find((call) => call.method === "select")?.args[0] ?? "");
        const kind = mine.some((call) => call.method === "filter") ? "exact" : selected.includes("client_search") ? "g" : "p";
        if (options.fail === kind) return Promise.resolve({ data: null, error: { message: "boom: secret phone 600123456" } }).then(resolve);
        return Promise.resolve({ data: options[kind] ?? [], error: null }).then(resolve);
      };
      return chain;
    },
  };
  const json = (body: unknown, init?: ResponseInit) => {
    const headers = new Headers(init?.headers);
    headers.set("Cache-Control", "private, no-store, max-age=0, must-revalidate");
    return Response.json(body, { ...init, headers });
  };
  const deps: Record<string, unknown> = {
    "next/server": { NextRequest: Request },
    "@/lib/http/operational-cache": { operationalJson: json },
    "@/lib/orders/global-search": globalSearch,
    "@/lib/orders/global-search-query": globalSearchQuery,
    "@/lib/orders/operational-access": { canReadOperationalOverview },
    "@/lib/supabase/server": {
      createClient: async () => {
        events.push("createClient");
        return supabase;
      },
    },
    "@/lib/tenant/access-response": {
      requireCurrentAccess: async (name: string) => {
        events.push(`guard:${name}`);
        if (options.denied) return { ok: false, response: Response.json({ code: "DENIED" }, { status: options.denied }) };
        return {
          ok: true,
          context: {
            tenant: { id: "tenant-a", name: "Taller", slug: "a" },
            membership: { role: options.role ?? "owner" },
            user: { id: "u" },
          },
        };
      },
      roleDeniedResponse: () => Response.json({ code: "ROLE" }, { status: 403 }),
    },
  };
  const source = readFileSync(new URL("../../app/api/orders/search/route.ts", import.meta.url), "utf8");
  const js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} as Record<string, (request: Request) => Promise<Response>> };
  const fakeConsole = new Proxy(console, {
    get: (target, prop) => (typeof prop === "string" && ["log", "error", "warn", "info", "debug"].includes(prop)
      ? (...args: unknown[]) => void consoleOutput.push(args)
      : Reflect.get(target, prop)),
  });
  new Function("require", "module", "exports", "console", js)((name: string) => {
    if (!(name in deps)) throw new Error(`Unexpected dependency ${name}`);
    return deps[name];
  }, mod, mod.exports, fakeConsole);
  return {
    calls,
    events,
    consoleOutput,
    source,
    get: (query = "sur4", extra = "") =>
      mod.exports.GET(new Request(`https://a.local/api/orders/search?q=${encodeURIComponent(query)}${extra}`)),
  };
}

const bodyOf = async (response: Response) => (await response.json()) as { results: Array<Record<string, unknown>>; has_more: boolean };
const eqCalls = (calls: Call[]) => calls.filter((call) => call.method === "eq").map((call) => call.args);

describe("GET /api/orders/search (ORD-09…ORD-12)", () => {
  it("only exposes GET, with no-store", async () => {
    const h = harness();
    const response = await h.get();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control")?.startsWith("private, no-store"), true);
    assert.deepEqual(await bodyOf(response), { results: [], has_more: false });
  });

  it("Sin sesión o sin membresía: 401/403/503 from the guard before any read, no admin client", async () => {
    for (const denied of [401, 403, 503] as const) {
      const h = harness({ denied });
      assert.equal((await h.get()).status, denied);
      assert.deepEqual(h.events, ["guard:GET /api/orders/search"]);
    }
    const source = harness().source;
    const reads = readFileSync(new URL("./global-search-query.ts", import.meta.url), "utf8");
    assert.match(source, /requireCurrentAccess\(/);
    for (const text of [source, reads]) {
      assert.equal(/lib\/supabase\/admin|createAdminClient|service_role|SERVICE_ROLE/.test(text), false);
    }
  });

  it("Consulta corta: 400 query_too_short without calling Supabase", async () => {
    for (const q of ["", " ", "a", "  a "]) {
      const h = harness();
      const response = await h.get(q);
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { error: "query_too_short" });
      assert.equal(h.events.includes("createClient"), false);
      assert.equal(h.calls.length, 0);
    }
  });

  it("Tenant en la petición y Miembro de dos tenants: every read is bound to the session tenant", async () => {
    const h = harness({ p: many(21, "p") });
    await h.get("sur4-0217", "&tenant_id=tenant-b&tenant=b&slug=b");
    const reads = new Set(h.calls.map((call) => call.read));
    assert.equal(reads.size, 3, "P, G and the extra read of the saturated P");
    for (const read of reads) {
      const mine = h.calls.filter((call) => call.read === read);
      assert.deepEqual(mine.filter((call) => call.method === "eq").map((call) => call.args), [["tenant_id", "tenant-a"]], `read ${read}`);
    }
    assert.equal(JSON.stringify(h.calls).includes("tenant-b"), false);
  });

  it("builds P and G as designed: closed select, clauses, embed filter, order and limit 21", async () => {
    const h = harness();
    await h.get("217");
    const [p, g] = ["1", "2"].map((read) => h.calls.filter((call) => call.read === read));
    assert.deepEqual(p.find((c) => c.method === "select")?.args, [GLOBAL_SEARCH_SELECT]);
    assert.deepEqual(p.find((c) => c.method === "or")?.args, [buildPriorityOrClause("217")]);
    assert.deepEqual(p.find((c) => c.method === "limit")?.args, [21]);
    assert.equal(String(g.find((c) => c.method === "select")?.args[0]).endsWith("client_search:clients()"), true);
    assert.deepEqual(g.filter((c) => c.method === "or").map((c) => c.args), [
      [buildGeneralOrClause("217")],
      [buildClientSearchOrValue("217"), { referencedTable: "client_search" }],
    ]);
    assert.deepEqual(g.find((c) => c.method === "limit")?.args, [21]);
    for (const reads of [p, g]) {
      assert.deepEqual(reads.filter((c) => c.method === "order").map((c) => c.args[0]), ["due_at", "created_at", "id"]);
      assert.equal(reads.some((c) => c.method === "filter"), false);
    }
    // No archived or client-state filter anywhere (ORD-09).
    assert.equal(/archived|active|is_active/.test(JSON.stringify(h.calls.map((c) => [c.method, c.args]).filter(([m]) => m !== "select"))), false);
  });

  it("Datos de contacto: select and response carry neither phone nor email", async () => {
    const h = harness({ g: [{ ...row("1", "A-1"), phone: "600", email: "x@y.z" } as GlobalSearchRow] });
    const response = await h.get("A-1");
    const body = JSON.stringify(await response.json());
    assert.equal(/phone|email|600|x@y\.z/.test(body), false);
    assert.equal(/phone|email/.test(GLOBAL_SEARCH_SELECT), false);
  });

  it("Pedido archivado: no archive filter and the result says archived", async () => {
    const h = harness({ g: [row("a", "SUR4-0001", { archived_at: "2026-11-05T00:00:00Z" }), row("b", "SUR4-0002")] });
    const { results } = await bodyOf(await h.get("sur4"));
    assert.deepEqual(results.map((r) => [r.reference, r.archived]).sort(), [["SUR4-0001", true], ["SUR4-0002", false]]);
  });

  it("Cero coincidencias, Justo veinte, Justo veintiuna y Muchas coincidencias", async () => {
    const run = async (g: GlobalSearchRow[], p: GlobalSearchRow[] = []) => bodyOf(await harness({ g, p }).get("trabajo"));
    assert.deepEqual(await run([]), { results: [], has_more: false });
    const twenty = await run(many(20, "g"));
    assert.deepEqual([twenty.results.length, twenty.has_more], [20, false]);
    const twentyOne = await run(many(21, "g"));
    assert.deepEqual([twentyOne.results.length, twentyOne.has_more], [20, true]);
    const thirty = await run(many(21, "g").concat(many(9, "extra")));
    assert.deepEqual([thirty.results.length, thirty.has_more], [20, true]);
  });

  it("Número abreviado con competidoras: 217 → SUR4-0217 first and has_more true", async () => {
    const priority = row("prio", "SUR4-0217", { due_at: "2020-01-01T00:00:00Z" });
    const h = harness({ p: [priority], g: many(21, "g", { title: "217", due_at: "2026-12-01T00:00:00Z" }) });
    const body = await bodyOf(await h.get("217"));
    assert.equal(body.results[0].reference, "SUR4-0217");
    assert.equal(body.results.length, 20);
    assert.equal(body.has_more, true);
  });

  it("Prioritaria fuera de la general: P has SUR4-0217 and G has 21 rows without it", async () => {
    const h = harness({ p: [row("prio", "SUR4-0217")], g: many(21, "g") });
    const body = await bodyOf(await h.get("000217"));
    assert.equal(body.results[0].id, "prio");
    assert.equal(body.results.length, 20);
    assert.equal(body.has_more, true);
    assert.equal(h.calls.some((call) => call.method === "filter"), false, "P not saturated: no extra read");
  });

  it("Saturación de la lectura prioritaria: extra read of the exact reference, which goes first", async () => {
    const h = harness({ p: many(21, "p"), exact: [row("exact", "SUR4-0217", { due_at: null })] });
    const body = await bodyOf(await h.get("sur4-0217"));
    assert.equal(body.results[0].id, "exact");
    assert.equal(body.results.length, 20);
    assert.equal(body.has_more, true);
    const extra = h.calls.filter((call) => call.read === "3");
    assert.deepEqual(extra.find((c) => c.method === "filter")?.args, ["reference", "imatch", "^sur4-0217$"]);
    assert.deepEqual(extra.find((c) => c.method === "limit")?.args, [1]);
    assert.deepEqual(eqCalls(extra), [["tenant_id", "tenant-a"]]);
  });

  it("no extra read when the saturated P already holds the equal reference", async () => {
    const h = harness({ p: [...many(20, "p"), row("e", "SUR4-0217")] });
    await h.get("SUR4-0217");
    assert.equal(h.calls.some((call) => call.method === "filter"), false);
  });

  it("Sin duplicados: an order in P and G appears once and counts once", async () => {
    const shared = row("same", "SUR4-0217");
    const body = await bodyOf(await harness({ p: [shared], g: [shared, ...many(19, "g")] }).get("217"));
    assert.equal(body.results.filter((r) => r.id === "same").length, 1);
    assert.equal(body.has_more, false);
  });

  it("answers 500 without echoing the searched text when a read fails", async () => {
    for (const fail of ["p", "g", "exact"] as const) {
      const h = harness({ fail, p: many(21, "p") });
      const response = await h.get("600123456");
      assert.equal(response.status, 500);
      const body = JSON.stringify(await response.json());
      assert.equal(body.includes("600123456"), false);
      assert.equal(body.includes("secret"), false);
    }
  });

  it("Privacidad de logs: the route never writes the searched text to the console", async () => {
    const h = harness({ fail: "g" });
    await h.get("600123456");
    await harness({ g: many(3, "g") }).get("600123456");
    assert.deepEqual(h.consoleOutput, []);
    const reads = readFileSync(new URL("./global-search-query.ts", import.meta.url), "utf8");
    assert.equal(/console\./.test(h.source) || /console\./.test(reads), false);
  });

  it("Permisos por rol: the five membership roles get results", async () => {
    for (const role of ROLES) {
      const h = harness({ role, g: [row("1", "A-1")] });
      const response = await h.get("A-1");
      assert.equal(response.status, 200, role);
      assert.equal((await bodyOf(response)).results.length, 1, role);
    }
    for (const role of ["", "ghost", "anon"]) {
      const response = await harness({ role }).get("A-1");
      assert.equal(response.status, 403, role || "empty role");
    }
  });
});
