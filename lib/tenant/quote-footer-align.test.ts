// QUO-09 (add-quote-footer-center-alignment): left or centered paragraphs in the
// quote footer, kept through sanitizing, storage, line projection, the editor
// toolbar and the server route; no other alignment, size or color.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import ts from "typescript";
import * as membershipRoles from "@/lib/auth/membership-roles";
import { alignMenuOptions, toolbarButtons } from "@/components/rich-text/rich-text-editor";
import { normalizeRichText, sanitizeRichText } from "@/lib/rich-text/html";
import { richTextAlignedLines, richTextLineStats, richTextLines } from "@/lib/rich-text/lines";
import { QUOTE_FOOTER_ALIGNS, TEXT_ALIGNS } from "@/lib/rich-text/text-styles";
import * as branding from "./branding";

const { parseQuoteFooter, quoteFooterFromBranding, mergeBranding } = branding;
const FOOTER_OPTIONS = { paragraphAligns: QUOTE_FOOTER_ALIGNS };
const CENTERED = '<p>Empresa Ejemplo S.L.</p><p data-text-align="center">Calle Mayor 1 · 28000 Madrid</p>';

describe("QUO-09 centered quote footer", () => {
  it("Centrar un párrafo: the centered token is stored and read back on that paragraph only", () => {
    const saved = parseQuoteFooter(CENTERED);
    assert.equal(saved.ok, true);
    if (!saved.ok) return;
    assert.equal(saved.value, CENTERED);
    const next = mergeBranding({}, { quoteFooter: saved.value });
    assert.equal(quoteFooterFromBranding(next), CENTERED);
    // What the editor loads keeps the token (same normalization as the editor's `content`).
    assert.equal(normalizeRichText(quoteFooterFromBranding(next), FOOTER_OPTIONS), CENTERED);
    assert.deepEqual(
      richTextAlignedLines(CENTERED, FOOTER_OPTIONS).map((line) => line.align),
      ["left", "center"]
    );
  });

  it("Volver a la izquierda: left → centered → left leaves no attribute, byte for byte", () => {
    const original = "<p>Empresa Ejemplo S.L.</p><p>Calle Mayor 1 · 28000 Madrid</p>";
    const first = parseQuoteFooter(original);
    const centered = parseQuoteFooter(CENTERED);
    // The editor sets left by removing the attribute (`textAlign: null`).
    const back = parseQuoteFooter(CENTERED.replace(' data-text-align="center"', ""));
    assert.ok(first.ok && centered.ok && back.ok);
    if (!first.ok || !centered.ok || !back.ok) return;
    assert.equal(back.value, first.value);
    assert.equal(back.value?.includes("data-text-align"), false);
    // An explicit "left" value is not stored either.
    const explicitLeft = parseQuoteFooter(CENTERED.replace('"center"', '"left"'));
    assert.ok(explicitLeft.ok);
    if (explicitLeft.ok) assert.equal(explicitLeft.value, first.value);
    assert.ok(richTextAlignedLines(back.value ?? "", FOOTER_OPTIONS).every((line) => line.align === "left"));
  });

  it("Pie guardado antes del cambio: a footer without token keeps its text and every line is left", () => {
    const legacy = "Empresa Ejemplo S.L.\nCalle Mayor 1";
    const parsed = parseQuoteFooter(legacy);
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    assert.equal(parsed.value, "Empresa Ejemplo S.L.\nCalle Mayor 1");
    const aligned = richTextAlignedLines(parsed.value ?? "", FOOTER_OPTIONS);
    assert.deepEqual(aligned.map((line) => line.align), ["left", "left"]);
    assert.deepEqual(aligned.map((line) => line.runs), richTextLines(parsed.value ?? ""));
  });

  it("Saneado de valores no permitidos: only the centered token and the basic formats survive", () => {
    const hostile =
      '<p data-text-align="right">Derecha</p><p data-text-align="justify">Justificado</p>' +
      '<p data-text-align="center" style="color:red" class="x" onclick="alert(1)"><span data-text-size="xlarge" data-text-color="red" style="position:fixed">Grande</span> <strong>ok</strong></p>' +
      '<ul><li data-text-align="center"><p>Lista</p></li></ul><p><a href="https://example.org" data-text-align="center">web</a></p>' +
      "<script>alert(1)</script><img src=x onerror=alert(1)>";
    const clean = sanitizeRichText(hostile, FOOTER_OPTIONS);
    assert.equal(
      clean,
      '<p>Derecha</p><p>Justificado</p><p data-text-align="center">Grande <strong>ok</strong></p><ul><li><p>Lista</p></li></ul><p><a href="https://example.org" rel="noopener noreferrer">web</a></p>'
    );
    for (const forbidden of ["style", "class", "onclick", "data-text-size", "data-text-color", "<span", "script", "<img", "onerror", "right", "justify"]) {
      assert.equal(clean.includes(forbidden), false, forbidden);
    }
    // Saving (within the 4-line limit) applies the same sanitizing.
    const saved = parseQuoteFooter('<p data-text-align="right">Derecha</p><p data-text-align="center" style="color:red" onclick="x"><span data-text-size="xlarge">Grande</span></p><p data-text-align="justify">J</p>');
    assert.ok(saved.ok);
    if (saved.ok) assert.equal(saved.value, '<p>Derecha</p><p data-text-align="center">Grande</p><p>J</p>');
  });

  it("Valor de alineación manipulado: anything but exactly `center` is dropped", () => {
    for (const value of ["CENTER", "center ", " center", "center;color:red", '&quot;center&quot; onclick=&quot;x&quot;', "middle", ""]) {
      const clean = sanitizeRichText(`<p data-text-align="${value}">Texto</p>`, FOOTER_OPTIONS);
      assert.equal(clean, "<p>Texto</p>", JSON.stringify(value));
    }
  });

  it("Límites sin cambios: five lines with one centered are refused like without alignment; counts are equal", () => {
    const five = "<p>1</p><p>2</p><p>3</p><p>4</p><p>5</p>";
    const fiveCentered = five.replace("<p>3</p>", '<p data-text-align="center">3</p>');
    const plain = parseQuoteFooter(five), centered = parseQuoteFooter(fiveCentered);
    assert.equal(plain.ok, false);
    assert.equal(centered.ok, false);
    if (!plain.ok && !centered.ok) assert.equal(centered.error, plain.error);
    const text = "<p>Empresa</p><p>Calle Mayor 1 · Tel. 900 000 000</p>";
    assert.deepEqual(richTextLineStats(text.replace("<p>Calle", '<p data-text-align="center">Calle')), richTextLineStats(text));
    assert.equal(parseQuoteFooter(`<p data-text-align="center">${"a".repeat(401)}</p>`).ok, false);
  });

  it("Otros editores enriquecidos: order fields keep every style, other fields keep the basic vocabulary", () => {
    const styled = '<p data-text-align="right"><span data-text-size="large">Grande</span></p>';
    assert.equal(sanitizeRichText(styled, { textStyles: true }), styled);
    assert.equal(sanitizeRichText(styled, { textStyles: true, paragraphAligns: QUOTE_FOOTER_ALIGNS }), styled);
    assert.equal(sanitizeRichText('<p data-text-align="center">Texto</p>'), "<p>Texto</p>");
    // richTextLines (settings counters, other projections) still drops the token.
    assert.deepEqual(richTextLines(CENTERED).map((line) => line.map((run) => run.text).join("")), ["Empresa Ejemplo S.L.", "Calle Mayor 1 · 28000 Madrid"]);
    const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
    const settings = read("components/settings/organization-settings.tsx");
    assert.match(settings, /paragraphAligns=\{QUOTE_FOOTER_ALIGNS\}/);
    assert.equal(/\btextStyles\b/.test(settings), false);
    for (const file of ["components/orders/create-order-form.tsx", "components/orders/detail/order-notes.tsx", "components/orders/detail/order-production.tsx", "components/orders/detail/order-quick-actions.tsx"]) {
      assert.equal(read(file).includes("paragraphAligns"), false, file);
      assert.match(read(file), /\btextStyles\b/, file);
    }
    assert.equal(read("components/quotes/quote-commercial-editor.tsx").includes("paragraphAligns"), false);
  });
});

describe("QUO-09 editor toolbar", () => {
  const editor = {
    isActive: () => false,
    getAttributes: () => ({}),
    can: () => ({ undo: () => false, redo: () => false }),
    chain: () => ({}),
  } as never;
  const labels = (buttons: Array<{ label: string }>) => buttons.map((button) => button.label);

  it("Solo izquierda y centrada: the footer menu offers left and centered, without size or color", () => {
    assert.deepEqual(alignMenuOptions(QUOTE_FOOTER_ALIGNS), [
      { value: "left", label: "Izquierda" },
      { value: "center", label: "Centrada" },
    ]);
    const footer = labels(toolbarButtons(editor, false, false, QUOTE_FOOTER_ALIGNS));
    assert.ok(footer.includes("Alineación"));
    assert.equal(footer.includes("Tamaño del texto"), false);
    assert.equal(footer.includes("Color del texto"), false);
  });

  it("Otros editores enriquecidos: the order toolbar and the basic toolbar are unchanged", () => {
    const order = labels(toolbarButtons(editor, false, true));
    for (const label of ["Tamaño del texto", "Color del texto", "Alineación"]) assert.ok(order.includes(label), label);
    assert.deepEqual(alignMenuOptions(TEXT_ALIGNS.map((align) => align.value)).map((option) => option.label), ["Izquierda", "Centrada", "Derecha", "Justificada"]);
    const basic = labels(toolbarButtons(editor, false, false));
    for (const label of ["Tamaño del texto", "Color del texto", "Alineación"]) assert.equal(basic.includes(label), false, label);
    assert.deepEqual(labels(toolbarButtons(editor, false, false, [])), basic);
  });
});

describe("QUO-09 server permissions", () => {
  type Write = { table: string; update: unknown; tenant: unknown };
  function routeHarness(role: string) {
    const writes: Write[] = [];
    const supabase = {
      from(table: string) {
        let update: unknown, tenant: unknown;
        const chain: Record<string, unknown> = {
          select: () => chain,
          update: (value: unknown) => { update = value; return chain; },
          eq: (_column: string, value: unknown) => { tenant = value; return chain; },
          maybeSingle: async () => {
            if (update !== undefined) { writes.push({ table, update, tenant }); return { data: { tenant_id: tenant }, error: null }; }
            return { data: { business_name: "Taller", branding: {} }, error: null };
          },
        };
        return chain;
      },
    };
    const transpile = (file: string) => ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const load = (code: string, deps: Record<string, unknown>) => {
      const mod = { exports: {} as Record<string, unknown> };
      new Function("require", "module", "exports", code)((name: string) => {
        if (!(name in deps)) throw new Error(`Unexpected dependency ${name}`);
        return deps[name];
      }, mod, mod.exports);
      return mod.exports;
    };
    // The real requireOrganizationEditor and saveOrganizationSettings, with the session role.
    const organization = load(transpile("./organization.ts"), {
      "server-only": {},
      "@/lib/auth/membership-roles": membershipRoles,
      "@/lib/supabase/server": { createClient: async () => supabase },
      "@/lib/tenant/branding": branding,
      "@/lib/tenant/current-context": {
        getCurrentContext: async () => ({ tenant: { id: "tenant-a", name: "Taller" }, membership: { role }, user: { id: "u" } }),
      },
    });
    const route = load(transpile("../../app/api/settings/organization/route.ts"), {
      "next/server": { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) } },
      "@/lib/tenant/branding": branding,
      "@/lib/tenant/organization": organization,
    }) as { PATCH: (request: { json: () => Promise<unknown> }) => Promise<{ status: number; body: Record<string, unknown> }> };
    return { writes, patch: () => route.PATCH({ json: async () => ({ quote_footer: CENTERED }) }) };
  }

  for (const role of ["owner", "admin"]) {
    it(`Permisos del servidor: ${role} stores the footer with its centered paragraph`, async () => {
      const h = routeHarness(role);
      const response = await h.patch();
      assert.equal(response.status, 200);
      assert.equal(h.writes.length, 1);
      assert.equal(h.writes[0].table, "tenant_settings");
      assert.equal(h.writes[0].tenant, "tenant-a");
      assert.equal((h.writes[0].update as { branding: { quote_footer: string } }).branding.quote_footer, CENTERED);
      assert.equal(response.body.quote_footer, CENTERED);
    });
  }
  for (const role of ["manager", "staff", "viewer"]) {
    it(`Permisos del servidor: ${role} is refused and nothing is stored`, async () => {
      const h = routeHarness(role);
      const response = await h.patch();
      assert.equal(response.status, 403);
      assert.equal(h.writes.length, 0);
    });
  }
});
