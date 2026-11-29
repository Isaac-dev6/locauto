"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { ApiError, api, errorMessage, type Profile } from "@/lib/api";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "forbidden" }
  | { status: "ready"; profile: Profile };

/**
 * Protège les pages `/admin`. L'API vérifie elle-même le droit à chaque requête :
 * ce contrôle sert seulement à afficher un message clair au lieu d'erreurs.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    api<Profile>("/auth/me")
      .then((profile) =>
        setState(profile.isPlatformAdmin ? { status: "ready", profile } : { status: "forbidden" }),
      )
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) {
          router.replace(`/connexion?next=${encodeURIComponent(pathname)}`);
          return;
        }
        setState({ status: "error", message: errorMessage(error) });
      });
  }, [pathname, router]);

  if (state.status === "loading") {
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
        <span className="sr-only">Chargement…</span>
        <span className="size-5 animate-spin rounded-full border-2 border-line-strong border-t-brand" />
      </div>
    );
  }
  if (state.status !== "ready") {
    return (
      <div className="mx-auto max-w-md px-6 py-24">
        <Alert tone="error">
          {state.status === "forbidden"
            ? "Cette page est réservée à l'équipe Locauto."
            : state.message}
        </Alert>
        <ButtonLink href="/pro" variant="secondary" className="mt-4">
          Aller à l&apos;espace pro
        </ButtonLink>
      </div>
    );
  }
  return (
    <div className="min-h-dvh">
      <AdminHeader email={state.profile.user.email} />
      <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
    </div>
  );
}

function AdminHeader({ email }: { email: string }) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/admin" className="rounded-sm" aria-label="Locauto, administration">
          <Logo />
        </Link>
        <span className="h-5 w-px bg-line-strong" aria-hidden="true" />
        <span className="text-sm font-medium text-ink">Administration</span>
        <div className="ml-auto flex items-center gap-3">
          <span className="hidden truncate text-sm text-ink-muted sm:inline">{email}</span>
          <ButtonLink href="/pro" variant="ghost" size="sm">
            Espace pro
          </ButtonLink>
          <Button
            variant="ghost"
            size="sm"
            loading={loggingOut}
            onClick={async () => {
              setLoggingOut(true);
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
    </header>
  );
}
