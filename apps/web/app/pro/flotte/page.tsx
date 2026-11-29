"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { Plate } from "@/components/fleet/plate";
import { VehicleSilhouette } from "@/components/fleet/vehicle-silhouette";
import { usePro } from "@/lib/pro-context";
import {
  CATEGORY_LABELS,
  FUEL_LABELS,
  TRANSMISSION_LABELS,
  formatMileage,
  type Vehicle,
} from "@/lib/vehicles";

type Status = "active" | "retired";

export default function FleetPage() {
  const { can } = usePro();
  const [status, setStatus] = useState<Status>("active");
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setVehicles(null);
    api<Vehicle[]>(`/fleet/vehicles?status=${status}`)
      .then((list) => !cancelled && setVehicles(list))
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [status]);

  if (!can("fleet.read")) {
    return <Alert tone="error">Votre rôle ne permet pas de consulter la flotte.</Alert>;
  }

  return (
    <>
      <PageHeader
        title="Flotte"
        description="Les véhicules de votre agence."
        actions={
          can("fleet.manage") ? (
            <ButtonLink href="/pro/flotte/nouveau">Ajouter un véhicule</ButtonLink>
          ) : undefined
        }
      />

      <div
        className="mb-4 inline-flex rounded-md border border-line bg-surface p-0.5"
        role="tablist"
        aria-label="Statut"
      >
        {(
          [
            ["active", "En service"],
            ["retired", "Retirés"],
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

      {error && <Alert tone="error">{error}</Alert>}

      {vehicles === null && !error ? (
        <p className="text-sm text-ink-muted">Chargement…</p>
      ) : vehicles && vehicles.length === 0 ? (
        <EmptyState status={status} canManage={can("fleet.manage")} />
      ) : vehicles ? (
        <Card className="overflow-hidden">
          <table className="hidden w-full text-left text-sm md:table" aria-label="Véhicules">
            <thead className="border-b border-line bg-surface-muted/60 text-xs text-ink-muted">
              <tr>
                <th className="px-5 py-2.5 font-medium">Immatriculation</th>
                <th className="px-5 py-2.5 font-medium">Véhicule</th>
                <th className="px-5 py-2.5 font-medium">Catégorie</th>
                <th className="px-5 py-2.5 font-medium">Énergie · boîte</th>
                <th className="px-5 py-2.5 text-right font-medium">Kilométrage</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {vehicles.map((v) => (
                <tr key={v.id} className="group relative hover:bg-surface-muted/50">
                  <td className="px-5 py-3">
                    <Link
                      href={`/pro/flotte/${v.id}`}
                      className="font-medium text-ink tabular-nums after:absolute after:inset-0"
                    >
                      <Plate value={v.registration} />
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-ink">
                    <span className="flex items-center gap-3">
                      <VehicleSilhouette
                        category={v.category}
                        color={v.color}
                        className="w-16 shrink-0"
                      />
                      <span>
                        {v.make} {v.model}
                        {v.year && <span className="ml-1.5 text-ink-subtle">{v.year}</span>}
                      </span>
                    </span>
                  </td>
                  <td className="px-5 py-3 text-ink-muted">{CATEGORY_LABELS[v.category]}</td>
                  <td className="px-5 py-3 text-ink-muted">
                    {FUEL_LABELS[v.fuel]} · {TRANSMISSION_LABELS[v.transmission]}
                  </td>
                  <td className="px-5 py-3 text-right text-ink-muted tabular-nums">
                    {formatMileage(v.mileageKm)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y divide-line md:hidden" aria-label="Véhicules">
            {vehicles.map((v) => (
              <li key={v.id}>
                <Link
                  href={`/pro/flotte/${v.id}`}
                  className="flex items-center gap-3 px-4 py-3.5 active:bg-surface-muted"
                >
                  <VehicleSilhouette
                    category={v.category}
                    color={v.color}
                    className="w-16 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium text-ink">
                        {v.make} {v.model}
                      </span>
                      <Plate value={v.registration} />
                    </div>
                    <p className="mt-1 text-sm text-ink-muted">
                      {CATEGORY_LABELS[v.category]} · {FUEL_LABELS[v.fuel]} ·{" "}
                      {formatMileage(v.mileageKm)}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </>
  );
}

function EmptyState({ status, canManage }: { status: Status; canManage: boolean }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-14 text-center">
      {status === "active" ? (
        <>
          <p className="font-medium text-ink">Aucun véhicule en service</p>
          <p className="mt-1 text-sm text-ink-muted">
            {canManage
              ? "Ajoutez vos véhicules un par un pour commencer."
              : "Un responsable de l'agence doit d'abord ajouter les véhicules."}
          </p>
          {canManage && (
            <ButtonLink href="/pro/flotte/nouveau" className="mt-5">
              Ajouter un véhicule
            </ButtonLink>
          )}
        </>
      ) : (
        <>
          <p className="font-medium text-ink">Aucun véhicule retiré</p>
          <p className="mt-1 text-sm text-ink-muted">
            Les véhicules vendus ou hors d'usage apparaîtront ici, avec leur historique.
          </p>
        </>
      )}
    </div>
  );
}
