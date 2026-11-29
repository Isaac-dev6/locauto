"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ADMIN_TIME_ZONE, type AdminOrganizationRow, type AdminOverview } from "@/lib/admin";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { organizationTypeLabel } from "@/lib/organization-types";

type Status = "all" | "active" | "suspended";

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone: ADMIN_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));

export default function AdminHomePage() {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [status, setStatus] = useState<Status>("all");
  const [query, setQuery] = useState("");
  const [list, setList] = useState<{
    organizations: AdminOrganizationRow[];
    truncated: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<AdminOverview>("/admin/overview")
      .then(setOverview)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ status });
      if (query.trim()) params.set("q", query.trim());
      api<{ organizations: AdminOrganizationRow[]; truncated: boolean }>(
        `/admin/organizations?${params.toString()}`,
      )
        .then((result) => {
          if (!cancelled) {
            setList(result);
            setError(null);
          }
        })
        .catch((e) => !cancelled && setError(errorMessage(e)));
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [status, query]);

  return (
    <>
      <PageHeader
        title="Agences"
        description="Les loueurs inscrits sur Locauto. Vous voyez leur activité en chiffres, jamais les données de leurs clients."
      />

      {overview && (
        <dl className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Tile label="Organisations" value={overview.organizationCount} />
          <Tile label="Nouvelles sur 30 jours" value={overview.newOrganizationsLast30Days} />
          <Tile label="Suspendues" value={overview.suspendedCount} />
          <Tile
            label="Comptes utilisateurs"
            value={overview.userCount}
            hint={`dont ${overview.verifiedUserCount} confirmés`}
          />
        </dl>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Rechercher une agence"
          placeholder="Rechercher par nom…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 w-full max-w-md rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-subtle focus:border-focus focus:ring-2 focus:ring-focus/30 focus:outline-none"
        />
        <div
          className="inline-flex rounded-md border border-line bg-surface p-0.5"
          role="tablist"
          aria-label="Statut"
        >
          {(
            [
              ["all", "Toutes"],
              ["active", "Actives"],
              ["suspended", "Suspendues"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={status === value}
              onClick={() => setStatus(value)}
              className={cn(
                "h-8 rounded-[5px] px-3 text-sm transition-colors",
                status === value
                  ? "bg-surface-muted font-medium text-ink"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {list === null && !error ? (
        <p className="text-sm text-ink-muted">Chargement…</p>
      ) : list && list.organizations.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong px-6 py-14 text-center">
          <p className="font-medium text-ink">Aucune organisation ne correspond</p>
        </div>
      ) : list ? (
        <Card className="overflow-hidden">
          <div
            className="hidden gap-x-6 border-b border-line px-5 py-2.5 text-xs font-medium text-ink-subtle sm:grid sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.6fr))_minmax(0,0.8fr)]"
            aria-hidden="true"
          >
            <span>Organisation</span>
            <span>Véhicules</span>
            <span>Réservations</span>
            <span>Sur 30 jours</span>
            <span>Inscrite le</span>
          </div>
          <ul className="divide-y divide-line" aria-label="Organisations">
            {list.organizations.map((o) => (
              <li key={o.id}>
                <Link
                  href={`/admin/agences/${o.id}`}
                  className="grid gap-x-6 gap-y-1 px-5 py-3.5 hover:bg-surface-muted/50 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.6fr))_minmax(0,0.8fr)] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium text-ink">{o.name}</span>
                      {o.suspendedAt && <Badge>Suspendue</Badge>}
                    </span>
                    <span className="block truncate text-sm text-ink-muted">
                      {organizationTypeLabel(o.type)} · {o.memberCount}{" "}
                      {o.memberCount > 1 ? "membres" : "membre"}
                      {o.ownerEmail ? ` · ${o.ownerEmail}` : ""}
                    </span>
                  </span>
                  <Count label="Véhicules" value={o.activity.vehicleCount} />
                  <Count label="Réservations" value={o.activity.bookingCount} />
                  <Count label="Sur 30 jours" value={o.activity.bookingsLast30Days} />
                  <span className="text-sm text-ink-muted">{shortDate(o.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {list?.truncated && (
        <p className="mt-3 text-sm text-ink-muted">
          Seules les 200 organisations les plus récentes sont affichées : affinez la recherche.
        </p>
      )}
    </>
  );
}

function Tile({ label, value, hint }: { label: string; value: number; hint?: string }) {
  return (
    <div className="rounded-lg border border-line bg-surface px-5 py-4 shadow-card">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold tracking-[-0.01em] text-ink tabular-nums">
        {value}
      </dd>
      {hint && <dd className="mt-0.5 text-xs text-ink-subtle">{hint}</dd>}
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <span className="text-sm text-ink tabular-nums">
      <span className="text-ink-subtle sm:hidden">{label} : </span>
      {value}
    </span>
  );
}
