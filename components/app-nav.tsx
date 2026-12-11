"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, CircleHelp, Menu, Search, X } from "lucide-react";

import { GlobalOrderSearchDialog } from "@/components/orders/global-search/global-order-search-dialog";
import { ProEarlyAccessBadge } from "@/components/pro/pro-early-access-badge";
import { SessionIdentity } from "@/components/session-identity";
import { TenantBrand } from "@/components/tenant-brand";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  headerIdentityFromContext,
  type HeaderIdentity,
} from "@/lib/nav/identity";
import {
  navGroupIsActive,
  navItemIsActive,
  navStructureForRole,
  type AppNavEntry,
  type AppNavGroup,
  type AppNavItem,
  type NavLocation,
} from "@/lib/nav/items";
import {
  proEarlyAccessBadge,
  proEarlyAccessBadgeIsActive,
} from "@/lib/nav/pro-badge";
import { proEarlyAccessFromContext } from "@/lib/features/early-access";
import { activeNavAccent } from "@/lib/tenant/branding";
import {
  ORGANIZATION_IDENTITY_CHANGED,
  versionedLogoUrl,
  type OrganizationIdentityChange,
} from "@/lib/tenant/identity-events";
import { helpDocsUrl } from "@/lib/help/catalog";
import { canUseGlobalSearch, isSearchShortcut, shortcutHint } from "@/lib/orders/global-search-ui";
import { cn } from "@/lib/utils";

type TenantLabel = {
  displayName: string;
  logoUrl: string | null;
  brandColor: string | null;
};

function HelpLink({ className }: { className?: string }) {
  return (
    <a
      href={helpDocsUrl()}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        "inline-flex min-h-10 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      <CircleHelp className="size-4" aria-hidden="true" />
      Ayuda
    </a>
  );
}

function SearchButton({ hint, onClick }: { hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Buscar pedidos"
      aria-keyshortcuts="Control+K Meta+K"
      className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Search className="size-4" aria-hidden="true" />
      <span className="hidden md:inline">Buscar</span>
      <kbd className="hidden rounded border border-border px-1 text-[0.6875rem] font-normal md:inline">{hint}</kbd>
    </button>
  );
}

function linkClass(active: boolean, brandColor: string | null) {
  const accent = active ? activeNavAccent(brandColor) : null;
  return {
    className: cn(
      "inline-flex min-h-10 items-center rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      accent
        ? accent.className
        : "text-muted-foreground hover:bg-muted hover:text-foreground"
    ),
    style: accent?.style,
  };
}

function NavLinkItem({
  item,
  location,
  brandColor,
  onNavigate,
  className,
}: {
  item: AppNavItem;
  location: NavLocation;
  brandColor: string | null;
  onNavigate?: () => void;
  className?: string;
}) {
  const active = navItemIsActive(item, location);
  const link = linkClass(active, brandColor);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      onClick={onNavigate}
      className={cn(link.className, className)}
      style={link.style}
    >
      {item.label}
    </Link>
  );
}

function DesktopNavGroup({
  group,
  location,
  brandColor,
}: {
  group: AppNavGroup;
  location: NavLocation;
  brandColor: string | null;
}) {
  const groupActive = navGroupIsActive(group, location);
  const link = linkClass(groupActive, brandColor);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(link.className, "gap-1")}
          style={link.style}
          aria-current={groupActive ? "true" : undefined}
        >
          {group.label}
          <ChevronDown className="size-3.5 opacity-70" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[12rem]">
        {group.items.map((item) => {
          const active = navItemIsActive(item, location);
          return (
            <DropdownMenuItem key={item.id} asChild>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "min-h-10 cursor-pointer",
                  active && "bg-accent text-accent-foreground"
                )}
              >
                {item.label}
              </Link>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DesktopNav({
  entries,
  location,
  brandColor,
}: {
  entries: AppNavEntry[];
  location: NavLocation;
  brandColor: string | null;
}) {
  return (
    <nav
      className="hidden items-center gap-1 md:flex"
      aria-label="Navegación principal"
    >
      {entries.map((entry) =>
        entry.type === "link" ? (
          <NavLinkItem
            key={entry.item.id}
            item={entry.item}
            location={location}
            brandColor={brandColor}
          />
        ) : (
          <DesktopNavGroup
            key={entry.group.id}
            group={entry.group}
            location={location}
            brandColor={brandColor}
          />
        )
      )}
    </nav>
  );
}

function MobileNav({
  entries,
  location,
  brandColor,
  open,
  onOpenChange,
}: {
  entries: AppNavEntry[];
  location: NavLocation;
  brandColor: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <div className="md:hidden">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11 gap-2"
        aria-expanded={open}
        aria-controls="app-mobile-nav"
        onClick={() => onOpenChange(!open)}
      >
        {open ? <X className="size-4" /> : <Menu className="size-4" />}
        Menú
      </Button>

      {open ? (
        <nav
          id="app-mobile-nav"
          className="mt-3 space-y-3 rounded-md border border-border bg-card p-3"
          aria-label="Navegación principal"
        >
          <HelpLink className="w-full justify-start md:hidden" />
          {entries.map((entry) => {
            if (entry.type === "link") {
              return (
                <NavLinkItem
                  key={entry.item.id}
                  item={entry.item}
                  location={location}
                  brandColor={brandColor}
                  onNavigate={() => onOpenChange(false)}
                  className="w-full justify-start"
                />
              );
            }

            return (
              <div key={entry.group.id} className="space-y-1">
                <p className="px-2.5 pt-1 text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                  {entry.group.label}
                </p>
                <div className="flex flex-col gap-1">
                  {entry.group.items.map((item) => (
                    <NavLinkItem
                      key={item.id}
                      item={item}
                      location={location}
                      brandColor={brandColor}
                      onNavigate={() => onOpenChange(false)}
                      className="w-full justify-start pl-4"
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
      ) : null}
    </div>
  );
}

function AppNavFrame({
  pathname,
  searchParams,
  role,
  tenant,
  identity,
  ready,
  quotesEnabled,
  proEarlyAccess,
  searchOpen = false,
  onSearchOpenChange,
  searchHint = "Ctrl K",
}: {
  pathname: string;
  searchParams: URLSearchParams;
  role: string | null;
  tenant: TenantLabel | null;
  identity: HeaderIdentity | null;
  ready: boolean;
  quotesEnabled: boolean;
  proEarlyAccess: boolean;
  searchOpen?: boolean;
  onSearchOpenChange?: (open: boolean) => void;
  searchHint?: string;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location: NavLocation = { pathname, searchParams };
  const entries = navStructureForRole(ready ? role : null, {
    quotes: quotesEnabled,
  });
  const proBadge = proEarlyAccessBadge({ ready, proEarlyAccess });
  // ORD-13: only who can read orders gets the button (and, in AppNavContent, the shortcut).
  const canSearch = canUseGlobalSearch(role, ready) && onSearchOpenChange !== undefined;

  return (
    <header className="mb-6 -mx-6 dark:bg-secondary md:-mx-8 lg:-mx-10">
      <div className="flex items-center justify-between gap-3 border-b border-border/80 px-6 py-3 md:px-8 lg:px-10">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
          <TenantBrand
            displayName={tenant?.displayName ?? ""}
            logoUrl={tenant?.logoUrl}
            brandColor={tenant?.brandColor}
          />
          {proBadge ? (
            <ProEarlyAccessBadge
              badge={proBadge}
              active={proEarlyAccessBadgeIsActive(pathname)}
            />
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {canSearch ? <SearchButton hint={searchHint} onClick={() => onSearchOpenChange(true)} /> : null}
          <HelpLink className="hidden md:inline-flex" />
          <ThemeSwitcher />
          <SessionIdentity identity={ready ? identity : null} />
        </div>
      </div>

      <div className="border-b border-border/80 px-6 py-2 md:px-8 lg:px-10">
        <DesktopNav
          entries={entries}
          location={location}
          brandColor={tenant?.brandColor ?? null}
        />
        <MobileNav
          entries={entries}
          location={location}
          brandColor={tenant?.brandColor ?? null}
          open={mobileOpen}
          onOpenChange={setMobileOpen}
        />
      </div>
      {canSearch ? <GlobalOrderSearchDialog open={searchOpen} onOpenChange={onSearchOpenChange} /> : null}
    </header>
  );
}

function noopSubscribe() {
  return () => {};
}

function AppNavContent() {
  const pathname = usePathname() || "/";
  const searchParams = useSearchParams();
  const [role, setRole] = useState<string | null>(null);
  const [tenant, setTenant] = useState<TenantLabel | null>(null);
  const [identity, setIdentity] = useState<HeaderIdentity | null>(null);
  const [quotesEnabled, setQuotesEnabled] = useState(false);
  const [proEarlyAccess, setProEarlyAccess] = useState(false);
  const [ready, setReady] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // «⌘ K» or «Ctrl K»: the server and the first client render agree on «Ctrl K».
  const searchHint = useSyncExternalStore(
    noopSubscribe,
    () => shortcutHint(navigator.platform),
    () => "Ctrl K"
  );
  const canSearch = canUseGlobalSearch(role, ready);

  // ORD-13: one listener for Ctrl/Cmd+K, only for who can read orders. It also
  // works while a field has the focus; pressing it again refocuses the field.
  useEffect(() => {
    if (!canSearch) return;
    function onKeyDown(event: KeyboardEvent) {
      if (!isSearchShortcut(event)) return;
      event.preventDefault();
      if (searchOpen) {
        document.getElementById("global-order-search-input")?.focus();
      } else {
        setSearchOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canSearch, searchOpen]);

  useEffect(() => {
    let cancelled = false;
    let identityChanged = false;
    function updateIdentity(event: Event) {
      const { identity: updated, revision } = (event as CustomEvent<OrganizationIdentityChange>).detail;
      identityChanged = true;
      setTenant({
        displayName: updated.display_name,
        logoUrl: versionedLogoUrl(updated.logo_url, revision),
        brandColor: updated.branding.brand_color,
      });
    }
    window.addEventListener(ORGANIZATION_IDENTITY_CHANGED, updateIdentity);
    async function load() {
      try {
        const response = await fetch("/api/context", { cache: "no-store" });
        if (response.ok) {
          const context = await response.json();
          if (cancelled) return;
          setRole(context?.membership?.role ?? null);
          setQuotesEnabled(context?.features?.quotes === true);
          setProEarlyAccess(proEarlyAccessFromContext(context));
          setIdentity(headerIdentityFromContext(context));
          const tenantRecord = context?.tenant;
          const displayName =
            typeof tenantRecord?.display_name === "string"
              ? tenantRecord.display_name
              : typeof tenantRecord?.business_name === "string" &&
                  tenantRecord.business_name.trim()
                ? tenantRecord.business_name
                : typeof tenantRecord?.name === "string"
                  ? tenantRecord.name
                  : "";
          const brandColor =
            typeof tenantRecord?.branding?.brand_color === "string"
              ? tenantRecord.branding.brand_color
              : null;
          if (!identityChanged && (displayName || tenantRecord?.logo_url)) {
            setTenant({
              displayName,
              logoUrl:
                typeof tenantRecord?.logo_url === "string"
                  ? tenantRecord.logo_url
                  : null,
              brandColor,
            });
          }
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    }
    void load();
    return () => {
      cancelled = true;
      window.removeEventListener(ORGANIZATION_IDENTITY_CHANGED, updateIdentity);
    };
  }, []);

  return (
      <AppNavFrame
        pathname={pathname}
        searchParams={searchParams}
        role={role}
        tenant={tenant}
        identity={identity}
        ready={ready}
        quotesEnabled={quotesEnabled}
        proEarlyAccess={proEarlyAccess}
        searchOpen={searchOpen}
        onSearchOpenChange={setSearchOpen}
        searchHint={searchHint}
      />
  );
}

export function AppNav() {
  return (
    <Suspense
      fallback={
        <AppNavFrame
          pathname="/"
          searchParams={new URLSearchParams()}
          role={null}
          tenant={null}
          identity={null}
          ready={false}
          quotesEnabled={false}
          proEarlyAccess={false}
        />
      }
    >
      <AppNavContent />
    </Suspense>
  );
}
