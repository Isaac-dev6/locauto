"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { customerName, formatPhone, type Customer } from "@/lib/customers";
import { usePro } from "@/lib/pro-context";

type Status = "active" | "archived";

export default function CustomersPage() {
  const { can } = usePro();
  const [status, setStatus] = useState<Status>("active");
  const [query, setQuery] = useState("");
  const [customers, setCustomers] = useState<Customer[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Petite attente pour ne pas interroger l'API à chaque frappe.
    const timer = setTimeout(() => {
      const params = new URLSearchParams({ status });
      if (query.trim()) params.set("q", query.trim());
      api<Customer[]>(`/customers?${params.toString()}`)
        .then((list) => {
          if (!cancelled) {
            setCustomers(list);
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

  if (!can("customers.read")) {
    return <Alert tone="error">Votre rôle ne permet pas de consulter les clients.</Alert>;
  }

  const searching = query.trim() !== "";

  return (
    <>
      <PageHeader
        title="Clients"
        description="Les personnes et entreprises qui louent chez vous."
        actions={
          can("customers.manage") ? (
            <ButtonLink href="/pro/clients/nouveau">Ajouter un client</ButtonLink>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Rechercher un client"
          placeholder="Rechercher : nom, e-mail, téléphone, entreprise…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-10 w-full max-w-md rounded-md border border-line-strong bg-surface px-3 text-base text-ink placeholder:text-ink-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/30"
        />
        <div
          className="inline-flex rounded-md border border-line bg-surface p-0.5"
          role="tablist"
          aria-label="Statut"
        >
          {(
            [
              ["active", "Actifs"],
              ["archived", "Archivés"],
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

      {customers === null && !error ? (
        <p className="text-sm text-ink-muted">Chargement…</p>
      ) : customers && customers.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong px-6 py-14 text-center">
          <p className="font-medium text-ink">
            {searching
              ? "Aucun client ne correspond à cette recherche"
              : status === "active"
                ? "Aucun client pour l'instant"
                : "Aucun client archivé"}
          </p>
          {!searching && status === "active" && (
            <p className="mt-1 text-sm text-ink-muted">
              Ajoutez vos clients au fil des locations : leurs coordonnées et leur permis seront
              prêts pour le contrat.
            </p>
          )}
        </div>
      ) : customers ? (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line" aria-label="Clients">
            {customers.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/pro/clients/${c.id}`}
                  className="grid gap-x-6 gap-y-0.5 px-5 py-3.5 hover:bg-surface-muted/50 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.8fr)] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-ink">{customerName(c)}</span>
                    {c.companyName && (
                      <span className="block truncate text-sm text-ink-muted">{c.companyName}</span>
                    )}
                  </span>
                  <span className="truncate text-sm text-ink-muted">{c.email ?? "—"}</span>
                  <span className="truncate text-sm text-ink-muted tabular-nums">
                    {formatPhone(c.phone) ?? "—"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {customers && customers.length === 200 && (
        <p className="mt-3 text-sm text-ink-muted">
          Seuls les 200 premiers résultats sont affichés : affinez la recherche.
        </p>
      )}
    </>
  );
}
