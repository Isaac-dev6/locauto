"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { CommandPalette, openSearch } from "@/components/layout/command-palette";
import { ApiError, api, errorMessage, type CurrentOrganization, type Profile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ProContext, usePro, type ProContextValue } from "@/lib/pro-context";

const CREATE_PATH = "/pro/creer-agence";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  /** L'organisation active a été suspendue par l'équipe Locauto. */
  | { status: "suspended"; profile: Profile; message: string }
  | { status: "ready"; profile: Profile; current: CurrentOrganization | null };

/** Charge la session et l'organisation active, et protège toutes les pages `/pro`. */
export function ProShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    try {
      const profile = await api<Profile>("/auth/me");
      if (profile.memberships.length === 0) {
        setState({ status: "ready", profile, current: null });
        return;
      }
      let current: CurrentOrganization;
      try {
        current = await api<CurrentOrganization>("/organizations/current");
      } catch (error) {
        // Session sans organisation active (nouvelle connexion, membre retiré) : on active la première.
        if (
          error instanceof ApiError &&
          (error.code === "NO_ACTIVE_ORGANIZATION" || error.code === "NOT_A_MEMBER")
        ) {
          const first = profile.memberships[0]!;
          await api("/organizations/switch", { body: { organizationId: first.organizationId } });
          current = await api<CurrentOrganization>("/organizations/current");
        } else if (error instanceof ApiError && error.code === "ORGANIZATION_SUSPENDED") {
          setState({ status: "suspended", profile, message: error.message });
          return;
        } else {
          throw error;
        }
      }
      setState({ status: "ready", profile, current });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace(`/connexion?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setState({ status: "error", message: errorMessage(error) });
    }
  }, [pathname, router]);

  useEffect(() => {
    void load();
  }, [load]);

  const ready = state.status === "ready" ? state : null;
  const needsOrganization = ready !== null && ready.current === null;

  useEffect(() => {
    if (needsOrganization && pathname !== CREATE_PATH) router.replace(CREATE_PATH);
  }, [needsOrganization, pathname, router]);

  const value = useMemo<ProContextValue | null>(() => {
    if (!ready) return null;
    const capabilities = new Set(ready.current?.capabilities ?? []);
    return {
      profile: ready.profile,
      current: ready.current,
      refresh: load,
      can: (capability) => capabilities.has(capability),
    };
  }, [ready, load]);

  if (state.status === "error") {
    return (
      <div className="mx-auto max-w-md px-6 py-24">
        <Alert tone="error">{state.message}</Alert>
        <Button variant="secondary" className="mt-4" onClick={() => void load()}>
          Réessayer
        </Button>
      </div>
    );
  }

  if (state.status === "suspended") {
    return <SuspendedScreen profile={state.profile} message={state.message} reload={load} />;
  }

  if (!value || (needsOrganization && pathname !== CREATE_PATH)) {
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
        <span className="sr-only">Chargement…</span>
        <span className="size-5 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
      </div>
    );
  }

  return (
    <ProContext.Provider value={value}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <ProNavigation />
        {value.current && <CommandPalette />}
        <main className="mx-auto w-full max-w-6xl px-4 pt-6 pb-28 sm:px-6 sm:pt-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </ProContext.Provider>
  );
}

type NavItem = { href: string; label: string; icon: IconName };
type NavGroup = { label?: string; items: NavItem[] };

/**
 * Navigation de l'espace pro. Sur ordinateur : barre latérale groupée par usage.
 * Sur téléphone : barre du haut (marque, organisation, menu) et barre d'onglets en bas.
 * Seules les rubriques autorisées par le rôle apparaissent ; l'API revérifie chaque action.
 */
function ProNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const { profile, current, can } = usePro();

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);

  async function logout() {
    setLoggingOut(true);
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      router.replace("/connexion");
    }
  }

  const groups: NavGroup[] = current
    ? (
        [
          { items: [{ href: "/pro", label: "Aujourd'hui", icon: "home" }] },
          {
            label: "Activité",
            items: [
              ...(can("bookings.read")
                ? [
                    { href: "/pro/reservations", label: "Réservations", icon: "list" } as const,
                    { href: "/pro/planning", label: "Planning", icon: "calendar" } as const,
                  ]
                : []),
            ],
          },
          {
            label: "Parc",
            items: can("fleet.read") ? [{ href: "/pro/flotte", label: "Flotte", icon: "car" }] : [],
          },
          {
            label: "Relation",
            items: can("customers.read")
              ? [{ href: "/pro/clients", label: "Clients", icon: "users" }]
              : [],
          },
          {
            label: "Agence",
            items: [
              ...(can("members.read")
                ? [{ href: "/pro/equipe", label: "Équipe", icon: "team" } as const]
                : []),
              ...(can("pricing.manage")
                ? [{ href: "/pro/reglages", label: "Réglages", icon: "settings" } as const]
                : []),
            ],
          },
        ] as NavGroup[]
      ).filter((g) => g.items.length > 0)
    : [];
  const all = groups.flatMap((g) => g.items);
  // Barre d'onglets du téléphone : les rubriques du quotidien, le reste passe par le menu.
  const tabs = all.filter((i) =>
    ["/pro", "/pro/reservations", "/pro/planning", "/pro/flotte", "/pro/clients"].includes(i.href),
  );

  const initials =
    `${profile.user.firstName?.[0] ?? ""}${profile.user.lastName?.[0] ?? ""}`.toUpperCase() ||
    profile.user.email[0]!.toUpperCase();
  const fullName =
    [profile.user.firstName, profile.user.lastName].filter(Boolean).join(" ") || profile.user.email;

  const sidebar = (
    <div className="flex h-full flex-col gap-5 px-3 py-5">
      <Link href="/pro" className="w-fit rounded-sm px-2" aria-label="Locauto, espace pro">
        <Logo onDeep />
      </Link>
      {current && <OrganizationSwitcher />}
      {current && (
        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            openSearch();
          }}
          className="flex items-center gap-3 rounded-[10px] border border-deep-line px-3 py-2 text-sm text-deep-muted transition-colors hover:bg-white/5 hover:text-on-deep"
        >
          <Icon name="search" />
          <span className="flex-1 text-left">Rechercher</span>
          <kbd className="rounded border border-deep-line px-1.5 text-[11px]">⌘K</kbd>
        </button>
      )}
      <nav className="flex flex-col gap-4" aria-label="Navigation principale">
        {groups.map((group, index) => (
          <div key={group.label ?? index} className="flex flex-col gap-0.5">
            {group.label && (
              <p className="px-3 pb-1 text-[11px] font-semibold tracking-[0.1em] text-deep-muted uppercase">
                {group.label}
              </p>
            )}
            {group.items.map((item) => (
              <NavLink key={item.href} item={item} active={isCurrent(pathname, item.href)} />
            ))}
          </div>
        ))}
        {profile.isPlatformAdmin && (
          <div className="flex flex-col gap-0.5">
            <p className="px-3 pb-1 text-[11px] font-semibold tracking-[0.1em] text-deep-muted uppercase">
              Locauto
            </p>
            <NavLink
              item={{ href: "/admin", label: "Administration", icon: "shield" }}
              active={false}
            />
          </div>
        )}
      </nav>
      <div className="mt-auto flex items-center gap-3 border-t border-deep-line px-2 pt-4">
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-deep-accent text-xs font-bold text-deep"
          aria-hidden="true"
        >
          {initials}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-on-deep">{fullName}</span>
          <span className="block truncate text-xs text-deep-muted">{profile.user.email}</span>
        </span>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="justify-start text-deep-muted hover:bg-white/5 hover:text-on-deep"
        onClick={() => void logout()}
        loading={loggingOut}
      >
        Se déconnecter
      </Button>
    </div>
  );

  return (
    <>
      {/* Ordinateur */}
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto bg-deep text-on-deep lg:block">
        {sidebar}
      </aside>

      {/* Téléphone et tablette : barre du haut */}
      <header className="sticky top-0 z-20 flex h-14 items-center gap-3 bg-deep px-4 text-on-deep lg:hidden">
        <Link href="/pro" className="rounded-sm" aria-label="Locauto, espace pro">
          <Logo onDeep />
        </Link>
        {current && (
          <span className="min-w-0 truncate text-sm font-medium text-deep-muted">
            {current.organization.name}
          </span>
        )}
        {current && (
          <button
            type="button"
            className="ml-auto inline-flex size-10 items-center justify-center rounded-full text-on-deep hover:bg-white/10"
            aria-label="Rechercher"
            onClick={openSearch}
          >
            <Icon name="search" />
          </button>
        )}
        <button
          type="button"
          className={cn(
            "inline-flex size-10 items-center justify-center rounded-full text-on-deep hover:bg-white/10",
            !current && "ml-auto",
          )}
          aria-expanded={menuOpen}
          aria-controls="menu-pro"
          aria-label="Ouvrir le menu"
          onClick={() => setMenuOpen(true)}
        >
          <Icon name="menu" />
        </button>
      </header>

      {menuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Menu"
        >
          <button
            type="button"
            className="absolute inset-0 bg-ink/30"
            aria-label="Fermer le menu"
            onClick={() => setMenuOpen(false)}
          />
          <div
            id="menu-pro"
            className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto bg-deep text-on-deep shadow-pop"
          >
            {sidebar}
          </div>
        </div>
      )}

      {/* Téléphone et tablette : onglets du quotidien */}
      {tabs.length > 1 && (
        <nav
          className="fixed inset-x-0 bottom-0 z-20 flex border-t border-line bg-surface/95 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
          aria-label="Rubriques principales"
        >
          {tabs.map((item) => {
            const active = isCurrent(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex flex-1 flex-col items-center gap-0.5 rounded-md py-1 text-[11px] font-medium",
                  active ? "text-brand" : "text-ink-muted",
                )}
              >
                <Icon name={item.icon} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </>
  );
}

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm transition-colors",
        active
          ? "bg-brand font-semibold text-on-brand"
          : "text-on-deep/80 hover:bg-white/5 hover:text-on-deep",
      )}
    >
      <Icon name={item.icon} />
      {item.label}
    </Link>
  );
}

type IconName =
  | "home"
  | "list"
  | "calendar"
  | "car"
  | "users"
  | "team"
  | "settings"
  | "shield"
  | "menu"
  | "search";

const ICON_PATHS: Record<IconName, string> = {
  home: "M3 9.5 10 4l7 5.5V16a1 1 0 0 1-1 1h-3.5v-4.5h-5V17H4a1 1 0 0 1-1-1z",
  list: "M7 5h10M7 10h10M7 15h10M3.5 5h.01M3.5 10h.01M3.5 15h.01",
  calendar:
    "M5 4.5h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM3 8.5h14M7 3v3M13 3v3",
  car: "M3 13v-2.5l1.6-4A1.5 1.5 0 0 1 6 5.5h8a1.5 1.5 0 0 1 1.4 1L17 10.5V13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3.5 10.5h13M6.5 15.5v-1.5M13.5 15.5v-1.5",
  users:
    "M8 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 16.5c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5M13 4.2a3 3 0 0 1 0 5.6M15 12.3c1.3.6 2.1 2 2.5 4.2",
  team: "M10 3 4 5.5v4.2c0 3.4 2.5 6 6 7.3 3.5-1.3 6-3.9 6-7.3V5.5z",
  settings:
    "M10 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM10 2.5v2M10 15.5v2M17.5 10h-2M4.5 10h-2M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4M15.3 15.3l-1.4-1.4M6.1 6.1 4.7 4.7",
  shield: "M10 3 4 5.5v4.2c0 3.4 2.5 6 6 7.3 3.5-1.3 6-3.9 6-7.3V5.5zM7.5 10l1.8 1.8L12.8 8",
  menu: "M3.5 6h13M3.5 10h13M3.5 14h13",
  search: "M9 14.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM13 13l4 4",
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className="size-[18px] shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** Écran affiché quand l'organisation active est suspendue : on peut changer d'organisation ou se déconnecter. */
function SuspendedScreen({
  profile,
  message,
  reload,
}: {
  profile: Profile;
  message: string;
  reload: () => Promise<void>;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const others = profile.memberships.filter((m) => !m.suspended);
  return (
    <div className="mx-auto max-w-md px-6 py-24">
      <Logo />
      <h1 className="mt-8 text-xl font-semibold text-ink">Accès suspendu</h1>
      <Alert tone="error" className="mt-4">
        {message}
      </Alert>
      <div className="mt-6 flex flex-wrap gap-3">
        {others.map((m) => (
          <Button
            key={m.organizationId}
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await api("/organizations/switch", { body: { organizationId: m.organizationId } });
                await reload();
              } finally {
                setBusy(false);
              }
            }}
          >
            Passer à {m.name}
          </Button>
        ))}
        {profile.isPlatformAdmin && (
          <Link href="/admin" className="self-center text-sm text-ink underline">
            Administration
          </Link>
        )}
        <Button
          variant="ghost"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await api("/auth/logout", { method: "POST" });
            } finally {
              router.replace("/connexion");
            }
          }}
        >
          Se déconnecter
        </Button>
      </div>
    </div>
  );
}

function OrganizationSwitcher() {
  const { profile, current, refresh } = usePro();
  const [busy, setBusy] = useState(false);
  if (!current) return null;
  if (profile.memberships.length < 2) {
    return (
      <div className="rounded-[10px] border border-deep-line px-3 py-2">
        <span className="block truncate text-sm font-medium text-on-deep">
          {current.organization.name}
        </span>
      </div>
    );
  }
  return (
    <select
      aria-label="Organisation active"
      className="h-10 w-full truncate rounded-[10px] border border-deep-line bg-deep px-3 text-sm font-medium text-on-deep"
      value={current.organization.id}
      disabled={busy}
      onChange={async (e) => {
        setBusy(true);
        try {
          await api("/organizations/switch", { body: { organizationId: e.target.value } });
          await refresh();
        } finally {
          setBusy(false);
        }
      }}
    >
      {profile.memberships.map((m) => (
        <option key={m.organizationId} value={m.organizationId}>
          {m.name}
        </option>
      ))}
    </select>
  );
}

function isCurrent(pathname: string, href: string): boolean {
  return href === "/pro" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}
