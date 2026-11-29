"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Plate } from "@/components/fleet/plate";
import { StatusPill } from "@/components/fleet/status-pill";
import {
  VehiclePicture,
  VehicleSilhouette,
  VehicleStage,
  VehicleThumb,
} from "@/components/fleet/vehicle-silhouette";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import type { Planning, PlanningBlock } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import {
  dailyOccupancy,
  vehicleState,
  type VehicleState,
  type VehicleStatus,
} from "@/lib/fleet-status";
import { todayIn, zonedToIso } from "@/lib/dates";
import { usePro } from "@/lib/pro-context";
import {
  CATEGORY_LABELS,
  FUEL_LABELS,
  TRANSMISSION_LABELS,
  formatMileage,
  formatRegistration,
  type Vehicle,
} from "@/lib/vehicles";

type Status = "active" | "retired";
type View = "cards" | "list";
type Filter = "all" | VehicleStatus;

/** Les occupations sont lues sur deux mois à partir de maintenant (limite du planning côté API). */
const HORIZON_DAYS = 60;

const FILTER_LABELS: Record<Filter, string> = {
  all: "Tous",
  available: "Disponibles",
  rented: "En location",
  maintenance: "En entretien",
  unavailable: "Indisponibles",
};

export default function FleetPage() {
  const { can, current } = usePro();
  const timeZone = current?.organization.timezone ?? "Europe/Paris";
  const [status, setStatus] = useState<Status>("active");
  const [view, setView] = useState<View>("cards");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [vehicles, setVehicles] = useState<Vehicle[] | null>(null);
  const [states, setStates] = useState<Map<string, VehicleState> | null>(null);
  const [blocks, setBlocks] = useState<Map<string, PlanningBlock[]> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const canSeeBookings = can("bookings.read");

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

  // État du jour de chaque véhicule, calculé à partir de ses vraies occupations.
  useEffect(() => {
    if (status !== "active" || !canSeeBookings) return;
    let cancelled = false;
    const now = new Date();
    // Depuis minuit (heure de l'agence) : la bande des 14 jours montre aussi le début de journée.
    const params = new URLSearchParams({
      from: zonedToIso(`${todayIn(timeZone)}T00:00`, timeZone)!,
      to: new Date(now.getTime() + HORIZON_DAYS * 86_400_000).toISOString(),
    });
    api<Planning>(`/bookings/planning?${params.toString()}`)
      .then((planning) => {
        if (cancelled) return;
        const map = new Map<string, VehicleState>();
        const byVehicle = new Map<string, PlanningBlock[]>();
        for (const v of planning.vehicles) {
          const own = planning.blocks.filter((b) => b.vehicleId === v.id);
          byVehicle.set(v.id, own);
          map.set(v.id, vehicleState(own, now));
        }
        setStates(map);
        setBlocks(byVehicle);
      })
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [status, canSeeBookings, timeZone]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = {
      all: vehicles?.length ?? 0,
      available: 0,
      rented: 0,
      maintenance: 0,
      unavailable: 0,
    };
    if (states && vehicles)
      for (const v of vehicles) {
        const s = states.get(v.id)?.status;
        if (s) c[s] += 1;
      }
    return c;
  }, [vehicles, states]);

  const shown = useMemo(() => {
    if (!vehicles) return null;
    const q = query.trim().toLowerCase().replace(/[\s-]/g, "");
    return vehicles.filter((v) => {
      if (status === "active" && filter !== "all" && states?.get(v.id)?.status !== filter)
        return false;
      if (!q) return true;
      return `${v.make}${v.model}${v.registration}${v.color ?? ""}`
        .toLowerCase()
        .replace(/[\s-]/g, "")
        .includes(q);
    });
  }, [vehicles, states, filter, query, status]);

  if (!can("fleet.read")) {
    return <Alert tone="error">Votre rôle ne permet pas de consulter la flotte.</Alert>;
  }

  const summary =
    status === "active" && vehicles
      ? `${vehicles.length} véhicule${vehicles.length > 1 ? "s" : ""} en service${
          states
            ? ` · ${counts.available} disponible${counts.available > 1 ? "s" : ""} maintenant`
            : ""
        }`
      : "Les véhicules de votre agence.";

  return (
    <>
      <PageHeader
        title="Flotte"
        description={summary}
        actions={
          can("fleet.manage") ? (
            <ButtonLink href="/pro/flotte/nouveau">Ajouter un véhicule</ButtonLink>
          ) : undefined
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div
          className="inline-flex rounded-full border border-line bg-surface p-0.5"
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
              onClick={() => {
                setStatus(value);
                setFilter("all");
              }}
              className={cn(
                "h-8 rounded-full px-3.5 text-sm transition-colors",
                status === value
                  ? "bg-brand font-semibold text-on-brand"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Rechercher un véhicule"
          placeholder="Modèle, immatriculation, couleur…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 min-w-0 flex-1 basis-56 rounded-full border border-line-strong bg-surface px-4 text-sm text-ink placeholder:text-ink-subtle focus:border-focus focus:ring-4 focus:ring-focus/15 focus:outline-none sm:max-w-xs"
        />
        <div
          className="ml-auto inline-flex rounded-full border border-line bg-surface p-0.5"
          role="group"
          aria-label="Affichage"
        >
          {(
            [
              ["cards", "Cartes"],
              ["list", "Liste"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className={cn(
                "h-8 rounded-full px-3.5 text-sm transition-colors",
                view === value
                  ? "bg-brand font-semibold text-on-brand"
                  : "text-ink-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {status === "active" && states && vehicles && vehicles.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filtrer par état">
          {(["all", "available", "rented", "maintenance", "unavailable"] as const)
            .filter((f) => f === "all" || counts[f] > 0)
            .map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cn(
                  "h-8 rounded-full border px-3.5 text-sm transition-colors",
                  filter === f
                    ? "border-ink bg-ink text-canvas"
                    : "border-line-strong bg-surface text-ink-muted hover:text-ink",
                )}
              >
                {FILTER_LABELS[f]} · {counts[f]}
              </button>
            ))}
        </div>
      )}

      {error && <Alert tone="error">{error}</Alert>}

      {shown === null && !error ? (
        <p className="text-sm text-ink-muted">Chargement…</p>
      ) : vehicles && vehicles.length === 0 ? (
        <EmptyState status={status} canManage={can("fleet.manage")} />
      ) : shown && shown.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line-strong px-6 py-10 text-center text-sm text-ink-muted">
          Aucun véhicule ne correspond à cette recherche.
        </p>
      ) : shown && view === "cards" ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Véhicules">
          {shown.map((v) => (
            <li key={v.id}>
              <VehicleCard
                vehicle={v}
                state={status === "active" ? (states?.get(v.id) ?? null) : null}
                blocks={status === "active" ? (blocks?.get(v.id) ?? null) : null}
                retired={status === "retired"}
                timeZone={timeZone}
              />
            </li>
          ))}
        </ul>
      ) : shown ? (
        <FleetTable vehicles={shown} />
      ) : null}
    </>
  );
}

/** Nombre de jours de la bande d'occupation des cartes. */
const STRIP_DAYS = 14;

function VehicleCard({
  vehicle: v,
  state,
  blocks,
  retired,
  timeZone,
}: {
  vehicle: Vehicle;
  state: VehicleState | null;
  blocks: PlanningBlock[] | null;
  retired: boolean;
  timeZone: string;
}) {
  const days = blocks ? dailyOccupancy(blocks, todayIn(timeZone), STRIP_DAYS, timeZone) : null;
  const busy = days?.filter((d) => d.kind !== null).length ?? 0;
  return (
    <Link
      href={`/pro/flotte/${v.id}`}
      className="group block overflow-hidden rounded-lg border border-line/70 bg-surface shadow-card transition-shadow hover:shadow-pop"
    >
      <VehicleStage className="m-2.5 mb-0 flex h-44 items-end justify-center overflow-hidden px-7 pt-12 pb-1.5">
        {v.coverPhotoId ? (
          <VehiclePicture
            vehicleId={v.id}
            photoId={v.coverPhotoId}
            className="absolute inset-0 h-full w-full rounded-[12px] object-cover transition-transform duration-500 group-hover:scale-[1.03]"
            fallback={<CardDrawing v={v} />}
          />
        ) : (
          <CardDrawing v={v} />
        )}
        <span className="absolute top-3 left-3 z-10">
          {retired ? (
            <span className="inline-flex h-6 items-center rounded-full bg-surface px-2.5 text-xs font-medium text-ink-muted">
              Retiré
            </span>
          ) : state ? (
            <StatusPill status={state.status} />
          ) : null}
        </span>
        <span className="absolute top-3 right-3 z-10">
          <Plate value={v.registration} />
        </span>
      </VehicleStage>
      <div className="px-4 pt-3.5 pb-4">
        <div className="flex items-baseline justify-between gap-3">
          <span className="truncate font-display text-lg font-bold tracking-[-0.02em] text-ink">
            {v.make} {v.model}
          </span>
          {v.color && <span className="shrink-0 text-[13px] text-ink-muted">{v.color}</span>}
        </div>
        <p className="mt-2 flex flex-wrap gap-1.5 text-xs text-ink-muted">
          {[
            CATEGORY_LABELS[v.category],
            FUEL_LABELS[v.fuel],
            TRANSMISSION_LABELS[v.transmission],
            `${v.seats} places`,
          ].map((spec) => (
            <span key={spec} className="rounded-md bg-surface-muted px-2 py-0.5">
              {spec}
            </span>
          ))}
        </p>
        {days && (
          <div className="mt-3.5">
            <div
              className="grid gap-[3px]"
              style={{ gridTemplateColumns: `repeat(${STRIP_DAYS}, minmax(0, 1fr))` }}
              aria-hidden
            >
              {days.map((d, i) => (
                <span
                  key={d.day}
                  className={cn(
                    "h-2 rounded-[3px]",
                    d.kind === "booking" ? "bg-brand" : d.kind ? "bg-warning" : "bg-line-strong/70",
                    i === 0 && "outline-2 outline-offset-1 outline-ink",
                  )}
                />
              ))}
            </div>
            <p className="mt-1.5 flex justify-between text-xs text-ink-muted">
              <span>14 prochains jours</span>
              <span className="tabular-nums">
                {busy === 0 ? "libre" : `${busy} j occupé${busy > 1 ? "s" : ""} sur ${STRIP_DAYS}`}
              </span>
            </p>
          </div>
        )}
        {state && <NextLine state={state} timeZone={timeZone} />}
      </div>
    </Link>
  );
}

const shortDate = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

function NextLine({ state, timeZone }: { state: VehicleState; timeZone: string }) {
  let label: string;
  let value: string;
  if (state.status === "rented" && state.until) {
    label = "Retour prévu";
    value = shortDate(state.until, timeZone);
  } else if (state.status !== "available" && state.until) {
    label = "De retour en service";
    value = shortDate(state.until, timeZone);
  } else if (state.next) {
    label = state.next.kind === "booking" ? "Prochain départ" : "Prochaine immobilisation";
    value = shortDate(state.next.startsAt, timeZone);
  } else {
    label = "Prochain départ";
    value = "Aucune réservation";
  }
  return (
    <p className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-2.5 text-[13px] text-ink-muted">
      <span>{label}</span>
      <span className="font-semibold text-ink">{value}</span>
    </p>
  );
}

function FleetTable({ vehicles }: { vehicles: Vehicle[] }) {
  return (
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
                  aria-label={`${formatRegistration(v.registration)}, ${v.make} ${v.model}`}
                  className="font-medium text-ink tabular-nums after:absolute after:inset-0"
                >
                  <Plate value={v.registration} />
                </Link>
              </td>
              <td className="px-5 py-3 text-ink">
                <span className="flex items-center gap-3">
                  <VehicleThumb
                    category={v.category}
                    color={v.color}
                    vehicleId={v.id}
                    photoId={v.coverPhotoId}
                    className="w-20 shrink-0"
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
              <VehicleThumb
                category={v.category}
                color={v.color}
                vehicleId={v.id}
                photoId={v.coverPhotoId}
                className="w-20 shrink-0"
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
            Les véhicules vendus ou hors d&apos;usage apparaîtront ici, avec leur historique.
          </p>
        </>
      )}
    </div>
  );
}

/** Silhouette de la carte, quand le véhicule n'a pas (encore) de photo. */
function CardDrawing({ v }: { v: Vehicle }) {
  return (
    <VehicleSilhouette
      category={v.category}
      color={v.color}
      className="w-[86%] transition-transform duration-300 group-hover:-translate-y-1"
    />
  );
}
