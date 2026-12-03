import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  buildClientSearchOrValue,
  buildGeneralOrClause,
  buildPhonePatterns,
  phoneSearchDigits,
  buildPriorityOrClause,
  GLOBAL_SEARCH_SELECT,
  mergeSearchResults,
  parseGlobalSearchQuery,
  referenceEqualsRegex,
  referenceNumberOf,
  referenceNumberRegex,
  searchRank,
  type GlobalSearchRow,
} from "@/lib/orders/global-search";

const row = (id: string, reference: string, extra: Partial<GlobalSearchRow> = {}): GlobalSearchRow => ({
  id,
  reference,
  title: `Pedido ${reference}`,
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
const phoneMatches = (query: string, stored: string) =>
  buildPhonePatterns(query).some((pattern) => new RegExp(pattern, "i").test(stored));

describe("parseGlobalSearchQuery (ORD-12)", () => {
  it("rejects fewer than 2 characters after trimming", () => {
    for (const raw of [null, undefined, "", " ", "a", "  a  "]) {
      assert.deepEqual(parseGlobalSearchQuery(raw), { ok: false, reason: "query_too_short" });
    }
    assert.deepEqual(parseGlobalSearchQuery(" ab "), { ok: true, q: "ab" });
  });

  it("Consulta larga: cuts at 80 characters", () => {
    const parsed = parseGlobalSearchQuery("x".repeat(200));
    assert.equal(parsed.ok && parsed.q.length, 80);
  });
});

describe("priority read P (ORD-10)", () => {
  it("Referencia exacta: the whole reference, ignoring case, literal", () => {
    assert.equal(referenceEqualsRegex("sur4-0217"), "^sur4-0217$");
    assert.equal(new RegExp(referenceEqualsRegex("sur4-0217"), "i").test("SUR4-0217"), true);
    assert.equal(new RegExp(referenceEqualsRegex("sur4-0217"), "i").test("SUR4-02170"), false);
    assert.equal(searchRank("SUR4-0217", "sur4-0217"), 0);
    assert.equal(searchRank("SUR4-0217", "SUR4-0217"), 0);
  });

  it("Solo el número y Ceros de más: 217, 0217 y 000217 encuentran SUR4-0217 y no SUR4-10217", () => {
    for (const q of ["217", "0217", "000217"]) {
      assert.equal(referenceNumberOf(q), "217");
      const regex = new RegExp(referenceNumberRegex("217"), "i");
      assert.equal(regex.test("SUR4-0217"), true, q);
      assert.equal(regex.test("SUR4-217"), true, q);
      assert.equal(regex.test("SUR4-10217"), false, q);
      assert.equal(searchRank("SUR4-0217", q), 1, q);
      assert.equal(searchRank("SUR4-10217", q), 2, q);
    }
  });

  it("only digit-only queries with a non-zero number have a number read", () => {
    assert.equal(referenceNumberOf("0000"), null);
    assert.equal(referenceNumberOf("sur4-0217"), null);
    assert.equal(referenceNumberOf("21 7"), null);
    assert.equal(buildPriorityOrClause("sur4-0217"), 'reference.imatch."^sur4-0217$"');
    assert.equal(
      buildPriorityOrClause("217"),
      'reference.imatch."^217$",reference.imatch."-0*217$"'
    );
  });

  it("an equal reference ranks before an equal number", () => {
    assert.equal(searchRank("217", "217"), 0);
    assert.equal(searchRank("SUR4-0217", "217"), 1);
  });
});

/** `digitsRegex` is private: the pattern of some digits is those digits with separators allowed between. */
const patternOf = (digits: string) => [...digits].join("[^0-9]*");

describe("phone patterns (ORD-09)", () => {
  it("Teléfono con separadores: 600 12 34 56 ↔ 600-123-456", () => {
    assert.equal(phoneMatches("600 12 34 56", "600-123-456"), true);
    assert.equal(phoneMatches("600123456", "600 12 34 56"), true);
    assert.equal(phoneMatches("600 12 34 56", "+34 600-123-456"), true, "contains, so the stored prefix is fine");
  });

  it("Prefijo internacional: +34 600 12 34 56 es un número español completo y se busca por el nacional", () => {
    assert.deepEqual(buildPhonePatterns("+34 600 12 34 56"), [patternOf("600123456")]);
    for (const stored of ["600 12 34 56", "+34600123456", "0034 600 12 34 56", "+34 600-123-456"]) {
      assert.equal(phoneMatches("+34 600 12 34 56", stored), true, stored);
    }
  });

  it("Prefijo con 00 y separadores: (0034) 600.12.34.56 se busca por el nacional", () => {
    assert.deepEqual(buildPhonePatterns("(0034) 600.12.34.56"), [patternOf("600123456")]);
    assert.deepEqual(buildPhonePatterns("0034600123456"), [patternOf("600123456")]);
    for (const stored of ["600 12 34 56", "+34600123456", "0034 600 12 34 56", "+34 600-123-456"]) {
      assert.equal(phoneMatches("(0034) 600.12.34.56", stored), true, stored);
    }
  });

  it("Otro número español: +34 600 12 34 56 no encuentra 700 12 34 56, con o sin prefijo guardado", () => {
    for (const query of ["+34 600 12 34 56", "0034 600 12 34 56", "(0034) 600.12.34.56", "600 12 34 56"]) {
      for (const stored of ["700 12 34 56", "+34 700 12 34 56", "0034 700 12 34 56", "700123456"]) {
        assert.equal(phoneMatches(query, stored), false, `${query} vs ${stored}`);
      }
    }
    // The old country-code cuts (1 to 3 digits) turned this query into `00123456`, which does match.
    assert.equal(phoneMatches("+34 600 12 34 56", "700 12 34 56"), false);
    assert.equal(new RegExp(patternOf("00123456"), "i").test("700 12 34 56"), true, "the dropped cut was the false positive");
  });

  it("Alcance de las búsquedas parciales: solo se normaliza un número español completo", () => {
    // Partial with prefix, other countries, 00 of another country, no marker, or not starting 6-9: as typed.
    for (const [query, digits] of [
      ["+34 600 12", "3460012"],
      ["+34 600", "34600"],
      ["+351 912 345 678", "351912345678"],
      ["0044 7700 900123", "00447700900123"],
      ["34600123456", "34600123456"],
      ["+34 500 12 34 56", "34500123456"],
      ["+34 600 12 34 567", "346001234567"],
    ] as const) {
      assert.deepEqual(buildPhonePatterns(query), [patternOf(digits)], query);
    }
    // A partial number with prefix only finds phones stored with that prefix.
    assert.equal(phoneMatches("+34 600", "+34 600-123-456"), true);
    assert.equal(phoneMatches("+34 600", "0034 600123456"), true);
    assert.equal(phoneMatches("+34 600", "600 12 34 56"), false);
    // Partial national numbers match inside the stored value.
    assert.equal(phoneMatches("6001", "600 12 34 56"), true);
    assert.equal(phoneMatches("+351 912 345 678", "+351 912 345 678"), true);
    assert.equal(phoneMatches("912345678", "+351 912 345 678"), true);
  });

  it("never builds a pattern with fewer than 4 digits, and never more than one", () => {
    assert.deepEqual(buildPhonePatterns("123"), []);
    assert.deepEqual(buildPhonePatterns("ab"), []);
    assert.equal(buildPhonePatterns("1234").length, 1);
    for (const q of ["+34 600 12", "+1 555 0100", "0034 600 12 34 56", "+351 912 345 678", "+34 600 12 34 56", "sur4-0217"]) {
      const patterns = buildPhonePatterns(q);
      assert.ok(patterns.length <= 1, q);
      for (const pattern of patterns) assert.ok(pattern.split("[^0-9]*").length >= 4, `${q}: ${pattern}`);
    }
  });

  it("phoneSearchDigits is the single place that decides what is searched", () => {
    assert.equal(phoneSearchDigits("+34 600 12 34 56"), "600123456");
    assert.equal(phoneSearchDigits("(0034) 600.12.34.56"), "600123456");
    assert.equal(phoneSearchDigits("600 12 34 56"), "600123456");
    assert.equal(phoneSearchDigits("sur4-0217"), "40217");
  });
});

describe("literal text (ORD-09)", () => {
  it("Caracteres especiales: % * ( ) , \\ \" are escaped as regex and as PostgREST values", () => {
    const q = 'a%b*c(d)e,f\\g"h';
    const general = buildGeneralOrClause(q);
    const client = buildClientSearchOrValue(q);
    for (const clause of [general, client]) {
      assert.ok(clause.includes('\\\\\\\\g'), "backslash doubled twice (regex + PostgREST)");
      assert.ok(clause.includes('\\"h'), "double quote escaped");
      assert.ok(clause.includes("\\\\*c\\\\(d\\\\)e,f"), "regex metacharacters escaped; the comma stays inside the quoted value");
    }
    assert.equal(general.endsWith(",client_search.not.is.null"), true);
    const injection = buildGeneralOrClause("x).or(tenant_id.neq.0)");
    assert.equal((injection.match(/\.imatch\./g) ?? []).length, 2);
    assert.ok(injection.startsWith('reference.imatch.".*x\\\\)\\\\.or\\\\(tenant_id'), "the text stays inside the quoted regex");
  });

  it("client or covers name, company, contact, email and phone, not notes", () => {
    const value = buildClientSearchOrValue("600 12 34 56");
    for (const column of ["name", "company_name", "contact_name", "email", "phone"]) {
      assert.ok(value.includes(`${column}.imatch.`), column);
    }
    assert.equal(/notes|tax_id|address/.test(value), false);
    assert.equal(buildClientSearchOrValue("ana").includes("phone.imatch"), false);
  });

  it("the select is closed: no phone and no email of the client", () => {
    assert.equal(/phone|email|\*/.test(GLOBAL_SEARCH_SELECT), false);
    assert.ok(GLOBAL_SEARCH_SELECT.includes("client:clients(name)"));
  });
});

describe("mergeSearchResults (ORD-10, ORD-12)", () => {
  it("Cero coincidencias", () => {
    assert.deepEqual(mergeSearchResults([], [], "zz"), { results: [], hasMore: false });
  });

  it("Justo veinte coincidencias: 20 results, has_more false", () => {
    const merged = mergeSearchResults([], many(20, "g"), "x");
    assert.equal(merged.results.length, 20);
    assert.equal(merged.hasMore, false);
  });

  it("Justo veintiuna coincidencias: 20 results, has_more true", () => {
    const merged = mergeSearchResults([], many(21, "g"), "x");
    assert.equal(merged.results.length, 20);
    assert.equal(merged.hasMore, true);
  });

  it("Unión de lecturas: 15 de P y 10 distintas de G, ninguna saturada → 20 con las 15 de P primero y has_more true", () => {
    // The 15 of P have an equal number, so they lead whatever their dates.
    const pRanked = Array.from({ length: 15 }, (_, i) =>
      row(`p-${String(i).padStart(2, "0")}`, `P${i}-0217`, { created_at: "2020-01-01T00:00:00Z" })
    );
    const merged = mergeSearchResults(pRanked, many(10, "g"), "217");
    assert.equal(merged.results.length, 20);
    assert.equal(merged.hasMore, true);
    assert.deepEqual(merged.results.slice(0, 15).map((r) => r.id), pRanked.map((r) => r.id));
  });

  it("Sin duplicados: an order read by P and G appears once and counts once", () => {
    const shared = row("same", "SUR4-0217");
    const merged = mergeSearchResults([shared], [shared, ...many(19, "g")], "217");
    assert.equal(merged.results.filter((r) => r.id === "same").length, 1);
    assert.equal(merged.results.length, 20);
    assert.equal(merged.hasMore, false, "20 distinct orders, not 21");
    assert.equal(merged.results[0].id, "same");
  });

  it("Prioritaria fuera de la general: P ⊄ G still leads and has_more is true", () => {
    const priority = row("prio", "SUR4-0217", { due_at: "2020-01-01T00:00:00Z" });
    const g = many(21, "g", { due_at: "2026-12-01T00:00:00Z", title: "217" });
    const merged = mergeSearchResults([priority], g, "217");
    assert.equal(merged.results[0].id, "prio");
    assert.equal(merged.results.length, 20);
    assert.equal(merged.hasMore, true);
  });

  it("Exacta con muchas coincidencias: the equal reference leads over a 30-row general read", () => {
    const exact = row("exact", "SUR4-0217", { due_at: null });
    const merged = mergeSearchResults([exact], many(21, "g", { due_at: "2026-12-01T00:00:00Z" }), "sur4-0217");
    assert.equal(merged.results[0].reference, "SUR4-0217");
    assert.equal(merged.hasMore, true);
  });

  it("the equal reference goes before the equal number, then the rest by due date", () => {
    const rows = [
      row("rest-late", "ZZ-1", { due_at: "2026-12-30T00:00:00Z" }),
      row("number", "SUR4-0217", { due_at: "2020-01-01T00:00:00Z" }),
      row("equal", "217", { due_at: null }),
      row("rest-soon", "ZZ-2", { due_at: "2026-12-01T00:00:00Z" }),
      row("rest-null", "ZZ-3", { due_at: null }),
    ];
    assert.deepEqual(mergeSearchResults([], rows, "217").results.map((r) => r.id), [
      "equal",
      "number",
      "rest-late",
      "rest-soon",
      "rest-null",
    ]);
  });

  it("breaks ties by created_at desc and then id, and exposes archived without contact data", () => {
    const rows = [
      row("b", "A-1", { created_at: "2026-11-01T10:00:00Z", archived_at: "2026-11-05T00:00:00Z" }),
      row("a", "A-2", { created_at: "2026-11-01T10:00:00Z" }),
      row("c", "A-3", { created_at: "2026-11-02T10:00:00Z" }),
    ];
    const merged = mergeSearchResults([], rows, "zz");
    assert.deepEqual(merged.results.map((r) => r.id), ["c", "a", "b"]);
    assert.equal(merged.results[2].archived, true);
    assert.equal(merged.results[0].archived, false);
    assert.deepEqual(Object.keys(merged.results[0]).sort(), [
      "archived", "client_name", "due_at", "id", "reference", "status_name", "store_name", "title",
    ]);
  });

  it("has_more counts the union, not each read: 25 distinct from two unsaturated reads", () => {
    const merged = mergeSearchResults(many(15, "p"), many(10, "g"), "x");
    assert.equal(merged.hasMore, true);
    assert.equal(merged.results.length, 20);
  });
});

describe("phase79 SQL suite stays in step with the builders", () => {
  it("embeds the exact phone patterns buildPhonePatterns() produces", () => {
    const sql = readFileSync(path.join(process.cwd(), "supabase/tests/phase79_orders_global_search.sql"), "utf8");
    for (const q of ["600 12 34 56", "+34 600 12 34 56", "(0034) 600.12.34.56"]) {
      for (const pattern of buildPhonePatterns(q)) {
        assert.ok(sql.includes(`'${pattern}'`), `${q}: ${pattern}`);
      }
    }
    assert.ok(sql.includes("'-0*217$'") && sql.includes(`'${referenceEqualsRegex("SUR4-0217").replace("^SUR4", "^SUR4")}'`));
  });
});
