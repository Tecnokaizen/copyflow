import { Search, X } from "lucide-react";

import {
  searchAnnouncement,
  SEARCH_LIMIT,
  SEARCH_MIN_LENGTH,
  type SearchResultItem,
  type SearchState,
} from "@/lib/orders/global-search-ui";

export const SEARCH_LISTBOX_ID = "global-order-search-results";
export const SEARCH_INPUT_ID = "global-order-search-input";
export const searchOptionId = (index: number) => `global-order-search-option-${index}`;

function dueLabel(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : `Entrega ${date.toLocaleDateString("es-ES")}`;
}

function ResultRow({
  result,
  index,
  active,
  onSelect,
}: {
  result: SearchResultItem;
  index: number;
  active: boolean;
  onSelect: (result: SearchResultItem) => void;
}) {
  const details = [result.client_name, result.status_name, result.store_name, dueLabel(result.due_at)].filter(Boolean);
  return (
    <li
      id={searchOptionId(index)}
      role="option"
      aria-selected={active}
      // Keep the focus in the input: the list is driven by aria-activedescendant.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => onSelect(result)}
      className={`min-w-0 cursor-pointer border-b border-border/60 px-4 py-2.5 last:border-b-0 ${
        active ? "bg-accent text-accent-foreground" : "hover:bg-muted"
      }`}
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="shrink-0 text-sm font-semibold">{result.reference}</span>
        {result.archived ? (
          <span className="shrink-0 rounded border border-border px-1.5 text-[0.6875rem] font-medium uppercase tracking-wide text-muted-foreground">
            Archivado
          </span>
        ) : null}
        <span className="min-w-0 truncate text-sm">{result.title || "Sin título"}</span>
      </div>
      {details.length ? (
        <p className="mt-0.5 break-words text-xs text-muted-foreground">{details.join(" · ")}</p>
      ) : null}
    </li>
  );
}

/** Presentational: the dialog body for a controller state (testable without a DOM). */
export function GlobalOrderSearchView({
  state,
  onQueryChange,
  onKeyDown,
  onSelect,
  onRetry,
  onClose,
  inputRef,
}: {
  state: SearchState;
  onQueryChange: (value: string) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLInputElement>) => void;
  onSelect: (result: SearchResultItem) => void;
  onRetry: () => void;
  onClose: () => void;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const hasList = state.status === "results";
  return (
    <div className="flex max-h-full min-w-0 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          ref={inputRef}
          id={SEARCH_INPUT_ID}
          type="text"
          role="combobox"
          aria-label="Buscar pedidos"
          aria-expanded={hasList}
          aria-controls={SEARCH_LISTBOX_ID}
          aria-autocomplete="list"
          aria-activedescendant={hasList && state.active >= 0 ? searchOptionId(state.active) : undefined}
          autoComplete="off"
          spellCheck={false}
          maxLength={80}
          placeholder="Referencia, título, cliente, teléfono o email"
          value={state.query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={onKeyDown}
          className="min-h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
        />
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar búsqueda"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <p role="status" aria-live="polite" className="sr-only">
        {searchAnnouncement(state)}
      </p>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        {state.status === "idle" ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">
            Escribe al menos {SEARCH_MIN_LENGTH} caracteres para buscar entre todos los pedidos, también archivados.
          </p>
        ) : null}
        {state.status === "loading" ? (
          <p className="px-4 py-6 text-sm text-muted-foreground" data-state="loading">
            Buscando…
          </p>
        ) : null}
        {state.status === "error" ? (
          <div className="px-4 py-6" data-state="error">
            <p className="text-sm text-destructive">No se pudo buscar. Puedes reintentar.</p>
            <button
              type="button"
              onClick={onRetry}
              className="mt-3 inline-flex min-h-11 items-center rounded-md border border-input px-4 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Reintentar
            </button>
          </div>
        ) : null}
        {state.status === "empty" ? (
          <p className="break-words px-4 py-6 text-sm text-muted-foreground" data-state="empty">
            No hay pedidos que coincidan con «{state.query.trim()}».
          </p>
        ) : null}
        {hasList ? (
          <>
            <ul id={SEARCH_LISTBOX_ID} role="listbox" aria-label="Resultados">
              {state.results.map((result, index) => (
                <ResultRow key={result.id} result={result} index={index} active={index === state.active} onSelect={onSelect} />
              ))}
            </ul>
            {state.hasMore ? (
              <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                Hay más de {SEARCH_LIMIT} coincidencias: afina la búsqueda para ver el resto.
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}
