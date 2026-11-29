"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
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
      <div className="min-h-dvh">
        <ProHeader />
        <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      </div>
    </ProContext.Provider>
  );
}

function ProHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  const { profile, current, can } = usePro();

  async function logout() {
    setLoggingOut(true);
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      router.replace("/connexion");
    }
  }

  const nav = current
    ? [
        { href: "/pro", label: "Accueil" },
        ...(can("bookings.read") ? [{ href: "/pro/reservations", label: "Réservations" }] : []),
        ...(can("bookings.read") ? [{ href: "/pro/planning", label: "Planning" }] : []),
        ...(can("fleet.read") ? [{ href: "/pro/flotte", label: "Flotte" }] : []),
        ...(can("customers.read") ? [{ href: "/pro/clients", label: "Clients" }] : []),
        ...(can("members.read") ? [{ href: "/pro/equipe", label: "Équipe" }] : []),
        ...(can("pricing.manage") ? [{ href: "/pro/reglages", label: "Réglages" }] : []),
      ]
    : [];

  const initials =
    `${profile.user.firstName?.[0] ?? ""}${profile.user.lastName?.[0] ?? ""}`.toUpperCase() ||
    profile.user.email[0]!.toUpperCase();

  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/pro" className="rounded-sm" aria-label="Locauto, espace pro">
          <Logo />
        </Link>
        {current && (
          <>
            <span className="h-5 w-px bg-line-strong" aria-hidden="true" />
            <OrganizationSwitcher />
          </>
        )}
        <nav className="ml-2 hidden items-center gap-1 sm:flex" aria-label="Navigation principale">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm transition-colors",
                isCurrent(pathname, item.href)
                  ? "bg-surface-muted font-medium text-ink"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          {profile.isPlatformAdmin && (
            <Link
              href="/admin"
              className="rounded-md px-3 py-1.5 text-sm text-ink-muted hover:text-ink"
            >
              Administration
            </Link>
          )}
          <span
            className="hidden size-8 items-center justify-center rounded-full bg-brand-soft text-xs font-semibold text-brand sm:flex"
            title={profile.user.email}
            aria-hidden="true"
          >
            {initials}
          </span>
          <Button variant="ghost" size="sm" onClick={() => void logout()} loading={loggingOut}>
            Se déconnecter
          </Button>
        </div>
      </div>
      {nav.length > 1 && (
        <nav
          className="flex gap-1 border-t border-line px-4 py-2 sm:hidden"
          aria-label="Navigation principale"
        >
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isCurrent(pathname, item.href) ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm",
                isCurrent(pathname, item.href)
                  ? "bg-surface-muted font-medium text-ink"
                  : "text-ink-muted",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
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
      <span className="truncate text-sm font-medium text-ink">{current.organization.name}</span>
    );
  }
  return (
    <select
      aria-label="Organisation active"
      className="h-8 max-w-48 truncate rounded-md border border-transparent bg-transparent px-2 text-sm font-medium text-ink hover:border-line-strong"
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
