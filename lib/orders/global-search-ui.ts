/**
 * Global order search dialog (ORD-12, ORD-13, ORD-14): pure controller.
 *
 * The project has no DOM test environment, so everything that decides the
 * behaviour lives here and is tested with node:test: states, the wait for a
 * pause in typing, discarding superseded answers, keyboard navigation, the
 * shortcut and the visibility rule. The dialog only renders its state.
 */
import { canReadOperationalOverview } from "@/lib/orders/operational-access";

export const SEARCH_DEBOUNCE_MS = 250;
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_LIMIT = 20;

/** What `GET /api/orders/search` returns for each order. */
export type SearchResultItem = {
  id: string;
  reference: string;
  title: string | null;
  client_name: string | null;
  status_name: string | null;
  store_name: string | null;
  due_at: string | null;
  archived: boolean;
};

export type SearchResponse = { results: SearchResultItem[]; hasMore: boolean };
export type SearchFetcher = (query: string, signal: AbortSignal) => Promise<SearchResponse>;

export type SearchState = {
  /** What the person typed, untouched. */
  query: string;
  status: "idle" | "loading" | "results" | "empty" | "error";
  results: SearchResultItem[];
  hasMore: boolean;
  /** Highlighted option, -1 when there is none. */
  active: number;
};

export const IDLE_STATE: SearchState = { query: "", status: "idle", results: [], hasMore: false, active: -1 };

/** ORD-13: the button and the shortcut exist only for who can read orders. */
export function canUseGlobalSearch(role: string | null | undefined, ready: boolean): boolean {
  return ready && canReadOperationalOverview(role);
}

type ShortcutEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  isComposing?: boolean;
};

/** Ctrl+K / Cmd+K only: no Alt, no Shift, not while composing text (IME). */
export function isSearchShortcut(event: ShortcutEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.isComposing !== true &&
    event.key.toLowerCase() === "k"
  );
}

/** «⌘ K» on Apple platforms, «Ctrl K» elsewhere. */
export function shortcutHint(platform: string | null | undefined): string {
  return /mac|iphone|ipad|ipod/i.test(platform ?? "") ? "⌘ K" : "Ctrl K";
}

export function isSearchable(query: string): boolean {
  return query.trim().length >= SEARCH_MIN_LENGTH;
}

/** Announcement for assistive technology (ORD-14). */
export function searchAnnouncement(state: SearchState): string {
  switch (state.status) {
    case "loading":
      return "Buscando…";
    case "error":
      return "No se pudo buscar. Puedes reintentar.";
    case "empty":
      return "Sin resultados";
    case "results": {
      const count = state.results.length;
      const base = count === 1 ? "1 resultado" : `${count} resultados`;
      return state.hasMore ? `Más de ${SEARCH_LIMIT} resultados. Muestra los ${count} primeros; afina la búsqueda.` : base;
    }
    default:
      return "";
  }
}

export type SearchTimers = {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
};

export type SearchController = {
  getState: () => SearchState;
  setQuery: (raw: string) => void;
  retry: () => void;
  /** Moves the highlight; stops at both ends (no wrap). */
  moveActive: (delta: number) => void;
  /** The highlighted result, which Enter opens. */
  activeResult: () => SearchResultItem | null;
  reset: () => void;
  dispose: () => void;
};

/**
 * Waits for a pause in typing, cancels the superseded request and drops any
 * answer that is not for the latest query (ORD-12).
 */
export function createSearchController(options: {
  fetcher: SearchFetcher;
  onChange: (state: SearchState) => void;
  debounceMs?: number;
  timers?: SearchTimers;
}): SearchController {
  const debounceMs = options.debounceMs ?? SEARCH_DEBOUNCE_MS;
  const timers: SearchTimers = options.timers ?? {
    setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  let state: SearchState = IDLE_STATE;
  let timer: unknown = null;
  let abort: AbortController | null = null;
  let sequence = 0;

  const publish = (next: SearchState) => {
    state = next;
    options.onChange(state);
  };
  const cancelPending = () => {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
    abort?.abort();
    abort = null;
    sequence += 1;
  };

  function run(query: string) {
    const mine = ++sequence;
    abort?.abort();
    const controller = new AbortController();
    abort = controller;
    options
      .fetcher(query.trim(), controller.signal)
      .then((response) => {
        if (mine !== sequence) return;
        abort = null;
        publish(
          response.results.length === 0
            ? { query, status: "empty", results: [], hasMore: false, active: -1 }
            : { query, status: "results", results: response.results, hasMore: response.hasMore, active: 0 }
        );
      })
      .catch(() => {
        if (mine !== sequence) return;
        abort = null;
        publish({ query, status: "error", results: [], hasMore: false, active: -1 });
      });
  }

  return {
    getState: () => state,
    setQuery(raw) {
      cancelPending();
      if (!isSearchable(raw)) {
        publish({ ...IDLE_STATE, query: raw });
        return;
      }
      publish({ query: raw, status: "loading", results: [], hasMore: false, active: -1 });
      timer = timers.setTimeout(() => {
        timer = null;
        run(raw);
      }, debounceMs);
    },
    retry() {
      if (!isSearchable(state.query)) return;
      cancelPending();
      publish({ query: state.query, status: "loading", results: [], hasMore: false, active: -1 });
      run(state.query);
    },
    moveActive(delta) {
      if (state.status !== "results" || state.results.length === 0) return;
      const active = Math.min(state.results.length - 1, Math.max(0, state.active + delta));
      if (active !== state.active) publish({ ...state, active });
    },
    activeResult: () => (state.status === "results" ? (state.results[state.active] ?? null) : null),
    reset() {
      cancelPending();
      publish(IDLE_STATE);
    },
    dispose() {
      cancelPending();
    },
  };
}

/** Default fetcher: the session cookie travels, nothing is cached. */
export const fetchSearchResults: SearchFetcher = async (query, signal) => {
  const response = await fetch(`/api/orders/search?q=${encodeURIComponent(query)}`, {
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error(`search_${response.status}`);
  const body = (await response.json()) as { results?: SearchResultItem[]; has_more?: boolean };
  return { results: Array.isArray(body.results) ? body.results : [], hasMore: body.has_more === true };
};
