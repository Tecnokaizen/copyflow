import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { GlobalOrderSearchView } from "@/components/orders/global-search/global-order-search-view";
import {
  canUseGlobalSearch,
  createSearchController,
  IDLE_STATE,
  isSearchShortcut,
  searchAnnouncement,
  SEARCH_DEBOUNCE_MS,
  shortcutHint,
  type SearchFetcher,
  type SearchResultItem,
  type SearchState,
  type SearchTimers,
} from "@/lib/orders/global-search-ui";

const item = (id: string, reference = `SUR4-${id}`): SearchResultItem => ({
  id,
  reference,
  title: "Encuadernación",
  client_name: "Cliente Uno",
  status_name: "Nuevo",
  store_name: "Centro",
  due_at: "2026-10-30T16:00:00.000Z",
  archived: false,
});

/** Deterministic timers: nothing runs until the test advances the clock. */
function fakeTimers() {
  let now = 0;
  let nextId = 1;
  const pending = new Map<number, { at: number; callback: () => void }>();
  const timers: SearchTimers = {
    setTimeout: (callback, ms) => {
      const id = nextId++;
      pending.set(id, { at: now + ms, callback });
      return id;
    },
    clearTimeout: (handle) => void pending.delete(handle as number),
  };
  return {
    timers,
    pendingCount: () => pending.size,
    advance(ms: number) {
      now += ms;
      for (const [id, entry] of [...pending]) {
        if (entry.at <= now) {
          pending.delete(id);
          entry.callback();
        }
      }
    },
  };
}

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));

function deferredFetcher() {
  const requests: Array<{
    query: string;
    signal: AbortSignal;
    resolve: (value: { results: SearchResultItem[]; hasMore: boolean }) => void;
    reject: (error: Error) => void;
  }> = [];
  const fetcher: SearchFetcher = (query, signal) =>
    new Promise((resolve, reject) => {
      requests.push({ query, signal, resolve, reject });
    });
  return { fetcher, requests };
}

function setup() {
  const clock = fakeTimers();
  const remote = deferredFetcher();
  const states: SearchState[] = [];
  const controller = createSearchController({
    fetcher: remote.fetcher,
    onChange: (state) => states.push(state),
    timers: clock.timers,
  });
  return { clock, remote, states, controller };
}

describe("search controller (ORD-12)", () => {
  it("Escritura rápida: only the last query is sent after the pause", async () => {
    const { clock, remote, controller } = setup();
    for (const text of ["su", "sur", "sur4", "sur4-02"]) {
      controller.setQuery(text);
      clock.advance(SEARCH_DEBOUNCE_MS - 50);
    }
    assert.equal(remote.requests.length, 0, "no request while the typing continues");
    clock.advance(50);
    assert.deepEqual(remote.requests.map((request) => request.query), ["sur4-02"]);
    assert.equal(clock.pendingCount(), 0);
  });

  it("Escritura rápida: a late answer never replaces the current one and the old request is aborted", async () => {
    const { clock, remote, controller } = setup();
    controller.setQuery("sur");
    clock.advance(SEARCH_DEBOUNCE_MS);
    controller.setQuery("sur4");
    assert.equal(remote.requests[0].signal.aborted, true);
    clock.advance(SEARCH_DEBOUNCE_MS);
    assert.equal(remote.requests.length, 2);
    remote.requests[1].resolve({ results: [item("new")], hasMore: false });
    await tick();
    remote.requests[0].resolve({ results: [item("old")], hasMore: false });
    await tick();
    const state = controller.getState();
    assert.equal(state.status, "results");
    assert.deepEqual(state.results.map((result) => result.id), ["new"]);
    assert.equal(state.query, "sur4");
  });

  it("a late failure of a superseded request does not show an error", async () => {
    const { clock, remote, controller } = setup();
    controller.setQuery("sur");
    clock.advance(SEARCH_DEBOUNCE_MS);
    controller.setQuery("sur4");
    clock.advance(SEARCH_DEBOUNCE_MS);
    remote.requests[0].reject(new Error("aborted"));
    remote.requests[1].resolve({ results: [item("a")], hasMore: false });
    await tick();
    assert.equal(controller.getState().status, "results");
  });

  it("a query shorter than 2 characters never searches and cancels what is pending", () => {
    const { clock, remote, controller } = setup();
    controller.setQuery("sur");
    controller.setQuery("s");
    clock.advance(1000);
    assert.equal(remote.requests.length, 0);
    assert.equal(controller.getState().status, "idle");
    assert.equal(controller.getState().query, "s");
    controller.setQuery("  a ");
    assert.equal(controller.getState().status, "idle");
  });

  it("sends the trimmed text but keeps what was typed", async () => {
    const { clock, remote, controller } = setup();
    controller.setQuery("  sur4  ");
    clock.advance(SEARCH_DEBOUNCE_MS);
    assert.equal(remote.requests[0].query, "sur4");
    assert.equal(controller.getState().query, "  sur4  ");
  });
});

describe("search states (ORD-14)", () => {
  it("Carga: loading is not empty and shows its own text", async () => {
    const { controller } = setup();
    controller.setQuery("sur4");
    const loading = controller.getState();
    assert.equal(loading.status, "loading");
    const loadingHtml = renderToStaticMarkup(createElement(GlobalOrderSearchView, view(loading)));
    assert.ok(loadingHtml.includes('data-state="loading"') && loadingHtml.includes("Buscando…"));
    assert.equal(loadingHtml.includes('data-state="empty"'), false);
    const emptyHtml = renderToStaticMarkup(createElement(GlobalOrderSearchView, view({ ...loading, status: "empty" })));
    assert.ok(emptyHtml.includes('data-state="empty"'));
    assert.equal(emptyHtml.includes("Buscando"), false);
  });

  it("Error del servidor: error state with retry that keeps the query and searches again", async () => {
    const { clock, remote, controller } = setup();
    controller.setQuery("sur4");
    clock.advance(SEARCH_DEBOUNCE_MS);
    remote.requests[0].reject(new Error("search_500"));
    await tick();
    const failed = controller.getState();
    assert.equal(failed.status, "error");
    assert.equal(failed.query, "sur4");
    const html = renderToStaticMarkup(createElement(GlobalOrderSearchView, view(failed)));
    assert.ok(html.includes('data-state="error"') && html.includes("Reintentar") && html.includes('value="sur4"'));
    controller.retry();
    assert.equal(controller.getState().status, "loading");
    assert.equal(remote.requests.length, 2);
    assert.equal(remote.requests[1].query, "sur4");
    remote.requests[1].resolve({ results: [item("a")], hasMore: false });
    await tick();
    assert.equal(controller.getState().status, "results");
  });

  it("Sin resultados: empty message and a live region announcing 0 results", async () => {
    const { clock, remote, controller } = setup();
    controller.setQuery("zzzz");
    clock.advance(SEARCH_DEBOUNCE_MS);
    remote.requests[0].resolve({ results: [], hasMore: false });
    await tick();
    const state = controller.getState();
    assert.equal(state.status, "empty");
    const html = renderToStaticMarkup(createElement(GlobalOrderSearchView, view(state)));
    assert.ok(html.includes("No hay pedidos que coincidan con «zzzz»."));
    assert.match(html, /<p role="status" aria-live="polite" class="sr-only">Sin resultados<\/p>/);
  });

  it("announces the number of results, and that there are more than 20", () => {
    const results = [item("1"), item("2")];
    assert.equal(searchAnnouncement({ ...IDLE_STATE, status: "results", results, active: 0 }), "2 resultados");
    assert.equal(searchAnnouncement({ ...IDLE_STATE, status: "results", results: [item("1")], active: 0 }), "1 resultado");
    assert.match(searchAnnouncement({ ...IDLE_STATE, status: "results", results, hasMore: true, active: 0 }), /Más de 20 resultados/);
    assert.equal(searchAnnouncement(IDLE_STATE), "");
  });

  it("renders a combobox with a listbox, the active descendant and the archived flag", () => {
    const state: SearchState = {
      query: "sur4",
      status: "results",
      results: [item("a"), { ...item("b"), archived: true }],
      hasMore: true,
      active: 1,
    };
    const html = renderToStaticMarkup(createElement(GlobalOrderSearchView, view(state)));
    assert.ok(html.includes('role="combobox"') && html.includes('aria-expanded="true"'));
    assert.ok(html.includes('aria-activedescendant="global-order-search-option-1"'));
    assert.ok(html.includes('role="listbox"') && html.split('role="option"').length - 1 === 2);
    assert.ok(html.includes('id="global-order-search-option-1" role="option" aria-selected="true"'));
    assert.ok(html.includes("Archivado"));
    assert.ok(html.includes("Hay más de 20 coincidencias"));
    for (const text of ["Cliente Uno", "Nuevo", "Centro"]) assert.ok(html.includes(text), text);
    const list = html.slice(html.indexOf("<ul"), html.indexOf("</ul>"));
    assert.equal(/phone|email|teléfono|@/i.test(list), false, "the result rows carry no contact data");
  });

  it("Pantalla de móvil: the dialog markup is built to fit 360 px (full width, no horizontal scroll)", () => {
    const dialog = readFileSync(new URL("../../components/orders/global-search/global-order-search-dialog.tsx", import.meta.url), "utf8");
    assert.ok(dialog.includes("w-full") && dialog.includes("max-w-none") && dialog.includes("overflow-hidden"));
    assert.ok(dialog.includes("sm:w-[40rem]"), "fixed width only from sm up");
    const viewSource = readFileSync(new URL("../../components/orders/global-search/global-order-search-view.tsx", import.meta.url), "utf8");
    assert.ok(viewSource.includes("overflow-x-hidden") && viewSource.includes("min-w-0") && viewSource.includes("break-words"));
    assert.ok(viewSource.includes("size-11"), "touch targets of 44 px");
    assert.ok(viewSource.includes("sm:text-sm") && viewSource.includes("text-base"), "16 px input on mobile avoids the iOS zoom");
  });
});

describe("keyboard (ORD-14)", () => {
  async function withResults(count: number) {
    const ctx = setup();
    ctx.controller.setQuery("sur4");
    ctx.clock.advance(SEARCH_DEBOUNCE_MS);
    ctx.remote.requests[0].resolve({ results: Array.from({ length: count }, (_, i) => item(String(i))), hasMore: false });
    await tick();
    return ctx.controller;
  }

  it("Teclado: arrows move the highlight with a stop at both ends, Enter returns the highlighted id", async () => {
    const controller = await withResults(3);
    assert.equal(controller.getState().active, 0);
    assert.equal(controller.activeResult()?.id, "0");
    controller.moveActive(-1);
    assert.equal(controller.getState().active, 0, "stops at the top");
    controller.moveActive(1);
    controller.moveActive(1);
    assert.equal(controller.activeResult()?.id, "2");
    controller.moveActive(1);
    assert.equal(controller.getState().active, 2, "stops at the bottom");
  });

  it("there is nothing to select without results", () => {
    const { controller } = setup();
    controller.moveActive(1);
    assert.equal(controller.activeResult(), null);
    controller.setQuery("sur4");
    assert.equal(controller.activeResult(), null, "loading");
  });

  it("every result is selectable by click and the list is driven by aria-activedescendant", () => {
    const source = readFileSync(new URL("../../components/orders/global-search/global-order-search-dialog.tsx", import.meta.url), "utf8");
    assert.match(source, /ArrowDown/);
    assert.match(source, /ArrowUp/);
    assert.match(source, /key === "Enter"/);
    assert.match(source, /router\.push\(`\/orders\/\$\{result\.id\}`\)/);
    assert.match(source, /showModal\(\)/);
  });
});

describe("shortcut and visibility (ORD-13)", () => {
  const press = (over: Partial<Parameters<typeof isSearchShortcut>[0]> = {}) =>
    isSearchShortcut({ key: "k", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...over });

  it("Atajo desde otra pantalla: Ctrl+K and Cmd+K open it, in either case", () => {
    assert.equal(press({ ctrlKey: true }), true);
    assert.equal(press({ metaKey: true }), true);
    assert.equal(press({ ctrlKey: true, key: "K" }), true);
  });

  it("does not open with Alt, Shift, IME composition, another key or no modifier", () => {
    assert.equal(press({ ctrlKey: true, altKey: true }), false);
    assert.equal(press({ ctrlKey: true, shiftKey: true }), false);
    assert.equal(press({ ctrlKey: true, isComposing: true }), false);
    assert.equal(press({ ctrlKey: true, key: "j" }), false);
    assert.equal(press(), false);
  });

  it("Sin permiso: the button and the shortcut depend on canReadOperationalOverview", () => {
    for (const role of ["owner", "admin", "manager", "staff", "viewer"]) {
      assert.equal(canUseGlobalSearch(role, true), true, role);
      assert.equal(canUseGlobalSearch(role, false), false, `${role} before the context is ready`);
    }
    for (const role of [null, undefined, "", "guest"]) assert.equal(canUseGlobalSearch(role, true), false, String(role));
  });

  it("app-nav wires the button, the dialog and a single listener to that rule", () => {
    const nav = readFileSync(new URL("../../components/app-nav.tsx", import.meta.url), "utf8");
    assert.equal((nav.match(/addEventListener\("keydown"/g) ?? []).length, 1);
    assert.match(nav, /canUseGlobalSearch\(role, ready\)/);
    assert.match(nav, /if \(!canSearch\) return;/);
    assert.match(nav, /canSearch \? <SearchButton/);
    assert.match(nav, /canSearch \? <GlobalOrderSearchDialog/);
    assert.match(nav, /event\.preventDefault\(\);/);
    assert.match(nav, /aria-label="Buscar pedidos"/);
  });

  it("shows the Apple or the generic hint", () => {
    assert.equal(shortcutHint("MacIntel"), "⌘ K");
    assert.equal(shortcutHint("iPhone"), "⌘ K");
    assert.equal(shortcutHint("Win32"), "Ctrl K");
    assert.equal(shortcutHint("Linux x86_64"), "Ctrl K");
    assert.equal(shortcutHint(null), "Ctrl K");
  });
});

function view(state: SearchState) {
  return {
    state,
    onQueryChange: () => {},
    onKeyDown: () => {},
    onSelect: () => {},
    onRetry: () => {},
    onClose: () => {},
  };
}
