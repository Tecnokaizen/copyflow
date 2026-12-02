"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  createSearchController,
  fetchSearchResults,
  IDLE_STATE,
  type SearchController,
  type SearchResultItem,
  type SearchState,
} from "@/lib/orders/global-search-ui";
import { GlobalOrderSearchView } from "./global-order-search-view";

/**
 * ORD-13/ORD-14: modal search over every order of the tenant. A native
 * <dialog> opened with showModal() gives the focus trap, Escape and the inert
 * background; closing returns the focus to the element that had it (the
 * «Buscar» button or whatever was focused when Ctrl/Cmd+K was pressed).
 */
export function GlobalOrderSearchDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<SearchController | null>(null);
  const [state, setState] = useState<SearchState>(IDLE_STATE);

  useEffect(() => {
    const controller = createSearchController({ fetcher: fetchSearchResults, onChange: setState });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
    if (open) inputRef.current?.focus();
    else controllerRef.current?.reset();
  }, [open]);

  const select = useCallback(
    (result: SearchResultItem) => {
      onOpenChange(false);
      router.push(`/orders/${result.id}`);
    },
    [onOpenChange, router]
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    const controller = controllerRef.current;
    if (!controller) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      controller.moveActive(1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      controller.moveActive(-1);
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      const active = controller.activeResult();
      if (active) {
        event.preventDefault();
        select(active);
      }
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-label="Buscar pedidos"
      onClose={() => onOpenChange(false)}
      // Full screen below sm (360 px safe); a centered panel from sm up.
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-hidden bg-background p-0 text-foreground backdrop:bg-black/50 sm:inset-auto sm:left-1/2 sm:top-[10vh] sm:h-auto sm:max-h-[70vh] sm:w-[40rem] sm:-translate-x-1/2 sm:rounded-lg sm:border sm:border-border sm:shadow-lg"
    >
      <GlobalOrderSearchView
        state={state}
        inputRef={inputRef}
        onQueryChange={(value) => controllerRef.current?.setQuery(value)}
        onKeyDown={onKeyDown}
        onSelect={select}
        onRetry={() => controllerRef.current?.retry()}
        onClose={() => onOpenChange(false)}
      />
    </dialog>
  );
}
