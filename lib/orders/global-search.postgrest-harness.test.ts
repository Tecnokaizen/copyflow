/**
 * ORD-09…ORD-14, task 1.1 of add-global-order-search: PostgREST viability gate.
 *
 * Runs `runGlobalSearch` (the exact reads the route sends) through a real PostgREST
 * in front of the real migrated schema, with HS256 user JWTs so RLS applies end to
 * end. It proves what the SQL mirror (phase79) cannot: that PostgREST accepts the
 * `imatch` operator, the embed `client_search:clients()` with `not.is.null` in the
 * top-level `or`, and the `or` over the embedded table, and that the result is the
 * one the design requires. If any of this fails the change stops and is escalated:
 * there is no RPC or migration fallback in scope.
 *
 * Environment (all set by .github/workflows/orders-search-postgrest.yml):
 *   ORDERS_SEARCH_REST_URL    API gateway, e.g. http://127.0.0.1:54321
 *   ORDERS_SEARCH_JWT_SECRET  HS256 secret of the local stack
 *   ORDERS_SEARCH_ANON_KEY    optional: anon key of the local stack. When absent it is
 *                             derived from the secret (the local default anon key is the
 *                             HS256 token of {iss: supabase-demo, role: anon, exp: 1983812996})
 *   LOCAL_DB_URL            postgres URL used to commit the fixtures
 *   ORDERS_SEARCH_REQUIRE=1   fail instead of skipping when any of them is missing
 *
 * Without them (a laptop with no stack) the suite is skipped, never green by accident
 * in CI: the workflow sets ORDERS_SEARCH_REQUIRE=1.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { runGlobalSearch } from "@/lib/orders/global-search-query";

const REST_URL = process.env.ORDERS_SEARCH_REST_URL;
const JWT_SECRET = process.env.ORDERS_SEARCH_JWT_SECRET;
const DB_URL = process.env.LOCAL_DB_URL;
const REQUIRED = process.env.ORDERS_SEARCH_REQUIRE === "1";
const READY = Boolean(REST_URL && JWT_SECRET && DB_URL);

if (!READY && REQUIRED) {
  throw new Error(
    "ORDERS_SEARCH_REQUIRE=1 but ORDERS_SEARCH_REST_URL, ORDERS_SEARCH_JWT_SECRET or LOCAL_DB_URL is missing"
  );
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(claims: Record<string, unknown>): string {
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(JSON.stringify(claims));
  const signature = createHmac("sha256", JWT_SECRET as string).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

function signJwt(sub: string): string {
  return sign({
    sub,
    role: "authenticated",
    aud: "authenticated",
    iss: "supabase-demo",
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
}

/** The gateway's `apikey`: the stack's anon key, or the default one derived from the secret. */
const ANON_KEY = process.env.ORDERS_SEARCH_ANON_KEY || (JWT_SECRET ? sign({ iss: "supabase-demo", role: "anon", exp: 1983812996 }) : "");

function clientFor(userId: string): SupabaseClient {
  return createClient(REST_URL as string, ANON_KEY as string, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${signJwt(userId)}` } },
  });
}

function psql(sql: string): void {
  execFileSync("psql", [DB_URL as string, "-v", "ON_ERROR_STOP=1", "-q", "-X", "-f", "-"], {
    input: sql,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

const q = (value: string) => `'${value.replaceAll("'", "''")}'`;

describe("ORD-09…ORD-14 · PostgREST gate of the global order search", { skip: !READY }, () => {
  const run = randomUUID().slice(0, 8);
  const uuid = () => randomUUID();
  const t = { a: uuid(), b: uuid() };
  const u = { a: uuid(), b: uuid(), ab: uuid(), inactive: uuid(), outsider: uuid() };
  const status = { a: uuid(), b: uuid() };
  const ids = {
    ana: uuid(),
    beto: uuid(),
    carla: uuid(),
    dani: uuid(),
    eva: uuid(),
    fran: uuid(),
    ajena: uuid(),
  };
  const order = {
    ana: uuid(),
    beto: uuid(),
    carla: uuid(),
    dani: uuid(),
    eva: uuid(),
    fran: uuid(),
    archived: uuid(),
    ref217: uuid(),
    ref10217: uuid(),
    foreign: uuid(),
    foreignRef217: uuid(),
  };
  const tag = `ph79${run}`;

  /** Run the app's search as `userId` for the session tenant `tenantId`. */
  async function search(userId: string, tenantId: string, text: string) {
    const outcome = await runGlobalSearch(clientFor(userId), tenantId, text);
    assert.equal(outcome.ok, true, `search "${text}" must not fail`);
    if (!outcome.ok) throw new Error("unreachable");
    return outcome;
  }
  const refs = (outcome: { results: { reference: string }[] }) => outcome.results.map((r) => r.reference);
  const titles = (outcome: { results: { title: string | null }[] }) => outcome.results.map((r) => r.title);

  before(() => {
    const setUser = (id: string) =>
      `select set_config('request.jwt.claim.role','authenticated',false), set_config('request.jwt.claim.sub',${q(id)},false);`;
    const bulkOrders = (tenant: string, statusId: string, token: string, count: number, owner: string) =>
      `insert into public.orders (tenant_id, title, status_id, created_by)
         select ${q(tenant)}, ${q(`${token} `)} || lpad(n::text, 2, '0'), ${q(statusId)}, ${q(owner)}
         from generate_series(1, ${count}) n;`;
    psql(`
      insert into auth.users (id, email, raw_user_meta_data) values
        (${q(u.a)}, ${q(`a-${run}@phase79.test`)}, '{}'), (${q(u.b)}, ${q(`b-${run}@phase79.test`)}, '{}'),
        (${q(u.ab)}, ${q(`ab-${run}@phase79.test`)}, '{}'), (${q(u.inactive)}, ${q(`inactive-${run}@phase79.test`)}, '{}'),
        (${q(u.outsider)}, ${q(`outsider-${run}@phase79.test`)}, '{}');
      insert into public.profiles (id, full_name) values
        (${q(u.a)}, 'A'), (${q(u.b)}, 'B'), (${q(u.ab)}, 'AB'), (${q(u.inactive)}, 'Inactive'), (${q(u.outsider)}, 'Outsider');
      insert into public.tenants (id, name, slug, active) values
        (${q(t.a)}, ${q(`phase79a-${run}`)}, ${q(`phase79a-${run}`)}, true),
        (${q(t.b)}, ${q(`phase79b-${run}`)}, ${q(`phase79b-${run}`)}, true);
      insert into public.memberships (tenant_id, user_id, role, active) values
        (${q(t.a)}, ${q(u.a)}, 'owner', true), (${q(t.b)}, ${q(u.b)}, 'owner', true),
        (${q(t.a)}, ${q(u.ab)}, 'staff', true), (${q(t.b)}, ${q(u.ab)}, 'viewer', true),
        (${q(t.a)}, ${q(u.inactive)}, 'owner', true), (${q(t.b)}, ${q(u.inactive)}, 'owner', false);
      insert into public.order_statuses (id, tenant_id, name, code, active, sort_order, is_initial, is_ready, is_closed, is_cancelled) values
        (${q(status.a)}, ${q(t.a)}, 'Recibido', 'received', true, 1, true, false, false, false),
        (${q(status.b)}, ${q(t.b)}, 'Recibido', 'received', true, 1, true, false, false, false);

      ${setUser(u.a)}
      insert into public.clients (id, tenant_id, name, company_name, contact_name, email, phone, active) values
        (${q(ids.ana)}, ${q(t.a)}, ${q(`Ana Folio ${tag}`)}, ${q(`Folio ${tag} SL`)}, 'Ana', ${q(`ana.folio.${run}@example.test`)}, '600 12 34 56', true),
        (${q(ids.beto)}, ${q(t.a)}, ${q(`Beto Prefijo ${tag}`)}, null, null, ${q(`beto.${run}@example.test`)}, '+34 600-123-456', true),
        (${q(ids.carla)}, ${q(t.a)}, ${q(`Carla Cero ${tag}`)}, null, null, null, '0034 600123456', true),
        (${q(ids.dani)}, ${q(t.a)}, ${q(`Dani Otro ${tag}`)}, null, null, null, '+351 912 345 678', true),
        (${q(ids.eva)}, ${q(t.a)}, ${q(`Eva Baja ${tag}`)}, null, null, ${q(`eva.baja.${run}@example.test`)}, '611 22 33 44', false),
        (${q(ids.fran)}, ${q(t.a)}, ${q(`Fran Setecientos ${tag}`)}, null, null, null, '700 12 34 56', true);
      insert into public.orders (id, tenant_id, title, status_id, client_id, created_by) values
        (${q(order.ana)}, ${q(t.a)}, ${q(`Trabajo uno ${tag}`)}, ${q(status.a)}, ${q(ids.ana)}, ${q(u.a)}),
        (${q(order.beto)}, ${q(t.a)}, ${q(`Trabajo dos ${tag}`)}, ${q(status.a)}, ${q(ids.beto)}, ${q(u.a)}),
        (${q(order.carla)}, ${q(t.a)}, ${q(`Trabajo tres ${tag}`)}, ${q(status.a)}, ${q(ids.carla)}, ${q(u.a)}),
        (${q(order.dani)}, ${q(t.a)}, ${q(`Trabajo cuatro ${tag}`)}, ${q(status.a)}, ${q(ids.dani)}, ${q(u.a)}),
        (${q(order.eva)}, ${q(t.a)}, ${q(`Trabajo cinco ${tag}`)}, ${q(status.a)}, ${q(ids.eva)}, ${q(u.a)}),
        (${q(order.fran)}, ${q(t.a)}, ${q(`Trabajo seis ${tag}`)}, ${q(status.a)}, ${q(ids.fran)}, ${q(u.a)}),
        (${q(order.archived)}, ${q(t.a)}, ${q(`Trabajo archivado ${tag}`)}, ${q(status.a)}, null, ${q(u.a)});
      update public.orders set archived_at = now() where id = ${q(order.archived)};

      -- Reference number fixtures: 217 vs 10217 (the number is not a substring), and
      -- twenty-two prefixes sharing the number 500 (e.g. after slug changes).
      insert into public.orders (id, tenant_id, title, status_id, created_by) values
        (${q(order.ref217)}, ${q(t.a)}, ${q(`Ref numero ${tag}`)}, ${q(status.a)}, ${q(u.a)}),
        (${q(order.ref10217)}, ${q(t.a)}, ${q(`Ref numero largo ${tag}`)}, ${q(status.a)}, ${q(u.a)});
      update public.orders set reference = ${q(`${tag}-0217`)} where id = ${q(order.ref217)};
      update public.orders set reference = ${q(`${tag}-10217`)} where id = ${q(order.ref10217)};
      insert into public.orders (tenant_id, title, status_id, created_by, due_at)
        select ${q(t.a)}, ${q(`Prefijo ${tag} `)} || n, ${q(status.a)}, ${q(u.a)}, now() + make_interval(days => n)
        from generate_series(1, 22) n;
      update public.orders set reference = 'P' || lpad((regexp_replace(title, '^.* ', ''))::int::text, 2, '0') || '-0500'
        where tenant_id = ${q(t.a)} and title like ${q(`Prefijo ${tag} %`)};

      -- has_more boundaries: exactly 20 and exactly 21 matches of two private tokens.
      ${bulkOrders(t.a, status.a, `qwxa${run}`, 20, u.a)}
      ${bulkOrders(t.a, status.a, `qwxb${run}`, 21, u.a)}

      ${setUser(u.b)}
      insert into public.clients (id, tenant_id, name, email, phone, active) values
        (${q(ids.ajena)}, ${q(t.b)}, ${q(`Ana Ajena ${tag}`)}, ${q(`ana.ajena.${run}@example.test`)}, '600 12 34 56', true);
      insert into public.orders (id, tenant_id, title, status_id, client_id, created_by) values
        (${q(order.foreign)}, ${q(t.b)}, ${q(`Trabajo ajeno ${tag}`)}, ${q(status.b)}, ${q(ids.ajena)}, ${q(u.b)}),
        (${q(order.foreignRef217)}, ${q(t.b)}, ${q(`Ref numero ajena ${tag}`)}, ${q(status.b)}, null, ${q(u.b)});
      update public.orders set reference = ${q(`${tag}-0217`)} where id = ${q(order.foreignRef217)};
    `);
  });

  after(() => {
    // Fixtures live in a throwaway database of the CI job; nothing to clean there.
  });

  describe("ORD-10 · exact reference and number priority", () => {
    it("the exact reference is the first result, ignoring case", async () => {
      const outcome = await search(u.a, t.a, `${tag}-0217`.toUpperCase());
      assert.equal(outcome.results[0]?.reference, `${tag}-0217`);
    });

    it("the number finds PREFIX-0217 first and ranks it above a longer number", async () => {
      const outcome = await search(u.a, t.a, "217");
      const found = refs(outcome);
      assert.equal(found[0], `${tag}-0217`);
      // 10217 contains "217" as a substring: it may follow (rank 2) but never leads.
      assert.ok(found.indexOf(`${tag}-10217`) === -1 || found.indexOf(`${tag}-10217`) > 0);
    });

    it("leading zeros in the typed number are ignored", async () => {
      const outcome = await search(u.a, t.a, "00217");
      assert.equal(outcome.results[0]?.reference, `${tag}-0217`);
    });

    it("a saturated priority read stays within two reads: 20 results, all of the equal number, has_more true", async () => {
      const outcome = await search(u.a, t.a, "500");
      assert.equal(outcome.results.length, 20);
      assert.equal(outcome.hasMore, true, "22 prefixes sharing the number exceed 20");
      for (const result of outcome.results) assert.match(result.reference, /^P\d\d-0500$/);
    });

    it("references always have a prefix and a hyphen, so a digit-only query never equals one (two reads are enough)", async () => {
      // Orders created through the real trigger: the format that makes P's two conditions disjoint.
      const generated = await clientFor(u.a)
        .from("orders")
        .select("reference")
        .eq("tenant_id", t.a)
        .like("title", `qwxa${run} %`);
      assert.equal(generated.error, null);
      assert.equal((generated.data ?? []).length, 20);
      for (const { reference } of generated.data ?? []) {
        assert.match(String(reference), /^[A-Z0-9]+-\d{4,}$/, "PREFIX-NNNN, uppercase alphanumeric prefix, mandatory hyphen");
      }
      // The app role cannot rewrite a reference: the format cannot be broken from the application.
      const attempt = await clientFor(u.a).from("orders").update({ reference: "500" }).eq("id", order.ana).select("id");
      assert.ok(attempt.error !== null || (attempt.data ?? []).length === 0, "reference is not writable by the app role");
      const after = await clientFor(u.a).from("orders").select("reference").eq("id", order.ana).single();
      assert.match(String(after.data?.reference), /^[A-Z0-9]+-\d{4,}$/);
    });
  });

  describe("ORD-09 · what is searched", () => {
    it("finds archived orders", async () => {
      const outcome = await search(u.a, t.a, `Trabajo archivado ${tag}`);
      assert.deepEqual(titles(outcome), [`Trabajo archivado ${tag}`]);
      assert.equal(outcome.results[0]?.archived, true);
    });

    it("finds orders of a deactivated client, by order title and by client name", async () => {
      assert.equal((await search(u.a, t.a, `Eva Baja ${tag}`)).results.length, 1);
      assert.deepEqual(titles(await search(u.a, t.a, `Trabajo cinco ${tag}`)), [`Trabajo cinco ${tag}`]);
    });

    it("finds by client name, company, contact name and email fragment", async () => {
      assert.equal((await search(u.a, t.a, `Ana Folio ${tag}`)).results.length, 1);
      assert.equal((await search(u.a, t.a, `Folio ${tag} SL`)).results.length, 1);
      assert.equal((await search(u.a, t.a, `ana.folio.${run}`)).results.length, 1);
      assert.equal((await search(u.a, t.a, `beto.${run}@example`)).results.length, 1);
    });

    it("returns the closed projection (names only, no contact data)", async () => {
      const [first] = (await search(u.a, t.a, `Trabajo uno ${tag}`)).results;
      assert.ok(first);
      assert.deepEqual(Object.keys(first).sort(), [
        "archived",
        "client_name",
        "due_at",
        "id",
        "reference",
        "status_name",
        "store_name",
        "title",
      ]);
      assert.equal(first.client_name, `Ana Folio ${tag}`);
      assert.equal(first.status_name, "Recibido");
    });

    it("never fails on special characters, commas, parentheses or filter syntax", async () => {
      for (const text of [
        "100%_off",
        "a,b(c)",
        'say "hi"',
        "x).or(tenant_id.neq.0",
        "*",
        "\\",
        "a.b.c",
        "ñandú",
      ]) {
        const outcome = await runGlobalSearch(clientFor(u.a), t.a, text);
        assert.equal(outcome.ok, true, `"${text}" must be a literal, not a PostgREST error`);
      }
      assert.equal((await search(u.a, t.a, "x).or(tenant_id.neq.0")).results.length, 0);
      assert.equal((await search(u.a, t.a, "%%")).results.length, 0, "% is not a wildcard");
    });
  });

  describe("ORD-09 · phone numbers", () => {
    it("the national number finds every spelling stored for it", async () => {
      const outcome = await search(u.a, t.a, "600123456");
      const found = new Set(titles(outcome));
      for (const n of ["uno", "dos", "tres"]) assert.ok(found.has(`Trabajo ${n} ${tag}`), `Trabajo ${n}`);
      assert.equal(found.has(`Trabajo cuatro ${tag}`), false);
    });

    it("typed with the spacing of the stored value", async () => {
      assert.ok(titles(await search(u.a, t.a, "600 12 34 56")).includes(`Trabajo uno ${tag}`));
      assert.ok(titles(await search(u.a, t.a, "600-123-456")).includes(`Trabajo dos ${tag}`));
    });

    it("an international prefix (+34 / 0034) also finds a number stored without it", async () => {
      for (const text of ["+34 600 123 456", "+34600123456", "0034 600 123 456", "0034600123456"]) {
        const found = titles(await search(u.a, t.a, text));
        assert.ok(found.includes(`Trabajo uno ${tag}`), `${text} finds the national spelling`);
        assert.ok(found.includes(`Trabajo dos ${tag}`), `${text} finds the +34 spelling`);
        assert.ok(found.includes(`Trabajo tres ${tag}`), `${text} finds the 0034 spelling`);
      }
    });

    it("a complete Spanish number typed with +34 or 0034 never returns another Spanish number", async () => {
      for (const text of ["+34 600 12 34 56", "+34600123456", "0034 600 12 34 56", "0034600123456", "600 12 34 56"]) {
        const found = titles(await search(u.a, t.a, text));
        assert.equal(found.includes(`Trabajo seis ${tag}`), false, `${text} must not return 700 12 34 56`);
      }
      const seven = titles(await search(u.a, t.a, "+34 700 12 34 56"));
      assert.ok(seven.includes(`Trabajo seis ${tag}`));
      assert.equal(seven.includes(`Trabajo uno ${tag}`), false);
    });

    it("partial numbers: with a prefix they only find phones stored with it; national ones match inside", async () => {
      const prefixed = titles(await search(u.a, t.a, "+34 600"));
      assert.ok(prefixed.includes(`Trabajo dos ${tag}`), "+34 600-123-456");
      assert.ok(prefixed.includes(`Trabajo tres ${tag}`), "0034 600123456");
      assert.equal(prefixed.includes(`Trabajo uno ${tag}`), false, "600 12 34 56 is stored without prefix");
      assert.ok(titles(await search(u.a, t.a, "6001")).includes(`Trabajo uno ${tag}`));
    });

    it("a different country prefix does not match another country's number", async () => {
      const found = titles(await search(u.a, t.a, "+351 912 345 678"));
      assert.ok(found.includes(`Trabajo cuatro ${tag}`));
      assert.equal(found.includes(`Trabajo uno ${tag}`), false);
    });

    it("too few digits are not searched as a phone", async () => {
      const found = titles(await search(u.a, t.a, "600"));
      assert.equal(found.includes(`Trabajo uno ${tag}`), false, "3 digits are text only");
    });
  });

  describe("ORD-12 · has_more is exact over the deduplicated union", () => {
    it("exactly 20 matches: 20 results and has_more false", async () => {
      const outcome = await search(u.a, t.a, `qwxa${run}`);
      assert.equal(outcome.results.length, 20);
      assert.equal(outcome.hasMore, false);
    });

    it("exactly 21 matches: 20 results and has_more true", async () => {
      const outcome = await search(u.a, t.a, `qwxb${run}`);
      assert.equal(outcome.results.length, 20);
      assert.equal(outcome.hasMore, true);
    });

    it("the same order matched by P and G counts once", async () => {
      // Reference equal to the query matches P (equal) and G (substring).
      const outcome = await search(u.a, t.a, `${tag}-0217`);
      assert.equal(refs(outcome).filter((r) => r === `${tag}-0217`).length, 1);
    });
  });

  describe("ORD-11 · tenant isolation", () => {
    it("a multi-tenant member only gets the session tenant", async () => {
      const inA = await search(u.ab, t.a, "Ana");
      const inB = await search(u.ab, t.b, "Ana");
      assert.ok(inA.results.length > 0 && inB.results.length > 0);
      assert.equal(titles(inA).some((x) => x?.includes("ajeno")), false);
      assert.deepEqual(titles(inB).sort(), [`Trabajo ajeno ${tag}`]);
    });

    it("the same reference in two tenants returns only the session tenant's order", async () => {
      const inA = await search(u.ab, t.a, `${tag}-0217`);
      const inB = await search(u.ab, t.b, `${tag}-0217`);
      assert.equal(inA.results[0]?.id, order.ref217);
      assert.equal(inB.results[0]?.id, order.foreignRef217);
      assert.equal(inA.results.some((r) => r.id === order.foreignRef217), false);
      assert.equal(inB.results.some((r) => r.id === order.ref217), false);
    });

    it("the same phone in two tenants never crosses", async () => {
      const inB = await search(u.b, t.b, "600 12 34 56");
      assert.deepEqual(titles(inB), [`Trabajo ajeno ${tag}`]);
    });

    it("a user that is not a member gets nothing, with the tenant of someone else", async () => {
      assert.equal((await search(u.outsider, t.a, "Trabajo")).results.length, 0);
      assert.equal((await search(u.b, t.a, "Trabajo")).results.length, 0);
    });

    it("an inactive membership reads nothing of that tenant", async () => {
      assert.equal((await search(u.inactive, t.b, "Trabajo")).results.length, 0);
      assert.ok((await search(u.inactive, t.a, "Trabajo")).results.length > 0);
    });

    it("without the tenant filter RLS alone would mix the tenants of a member (why the filter is mandatory)", async () => {
      const raw = await clientFor(u.ab)
        .from("orders")
        .select("id, tenant_id")
        .filter("reference", "imatch", `^${tag}-0217$`);
      assert.equal(raw.error, null);
      assert.deepEqual((raw.data ?? []).map((r) => r.tenant_id).sort(), [t.a, t.b].sort());
    });
  });

  describe("performance of the reads on the real schema (smoke bound)", () => {
    it("a search over the fixtures answers well under the p95 target", async () => {
      const samples: number[] = [];
      for (const text of ["Trabajo", "217", `Ana Folio ${tag}`, "+34 600 123 456", `qwxb${run}`]) {
        const started = performance.now();
        await search(u.a, t.a, text);
        samples.push(performance.now() - started);
      }
      samples.sort((a, b) => a - b);
      // A smoke bound on a tiny dataset: the p95 target is measured on staging (task 6.2).
      assert.ok(samples[samples.length - 1] < 2000, `slowest ${samples[samples.length - 1].toFixed(0)}ms`);
    });
  });
});
