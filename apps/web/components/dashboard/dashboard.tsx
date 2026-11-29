"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { Plate } from "@/components/fleet/plate";
import { VehicleSilhouette } from "@/components/fleet/vehicle-silhouette";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { HANDOVER_LABELS, type Booking, type Planning } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { customerName } from "@/lib/customers";
import { addDays, todayIn, zonedToIso } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { type Movement, type Task, movementsOfDay, todayTasks } from "@/lib/today";

interface Today {
  departures: Booking[];
  returns: Booking[];
  onRentCount: number;
  fleetSize: number;
}

interface Stats {
  bookingCount: number;
  revenueCents: number;
  fleetSize: number;
  occupancyRate: number | null;
}

const monthName = (day: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long" }).format(
    new Date(`${day}T00:00:00Z`),
  );

const time = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone, hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );

function firstOfNextMonth(day: string): string {
  const d = new Date(`${day.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Tableau de bord de l'agence. Uniquement des chiffres calculés à partir des données réelles :
 * aucun encaissement n'est affiché, seulement les montants réservés.
 */
export function Dashboard({
  timeZone,
  canSeeStats,
  canManageFleet,
  aside,
}: {
  timeZone: string;
  canSeeStats: boolean;
  canManageFleet: boolean;
  /** Contenu ajouté sous « À faire » (raccourcis). */
  aside?: ReactNode;
}) {
  const today = todayIn(timeZone);
  const [planning, setPlanning] = useState<Planning | null>(null);
  const dayWindow = (day: string) => ({
    from: zonedToIso(`${day}T00:00`, timeZone)!,
    to: zonedToIso(`${addDays(day, 1)}T00:00`, timeZone)!,
  });
  const monthStart = `${today.slice(0, 7)}-01`;
  const [data, setData] = useState<Today | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const day = new URLSearchParams({
      from: zonedToIso(`${today}T00:00`, timeZone)!,
      to: zonedToIso(`${addDays(today, 1)}T00:00`, timeZone)!,
    });
    api<Today>(`/dashboard/today?${day.toString()}`)
      .then(setData)
      .catch((e) => setError(errorMessage(e)));
    // Aujourd'hui et demain : immobilisations du jour et départs du lendemain.
    const twoDays = new URLSearchParams({
      from: zonedToIso(`${today}T00:00`, timeZone)!,
      to: zonedToIso(`${addDays(today, 2)}T00:00`, timeZone)!,
    });
    api<Planning>(`/bookings/planning?${twoDays.toString()}`)
      .then(setPlanning)
      .catch((e) => setError(errorMessage(e)));
    if (!canSeeStats) return;
    const month = new URLSearchParams({
      from: zonedToIso(`${monthStart}T00:00`, timeZone)!,
      to: zonedToIso(`${firstOfNextMonth(monthStart)}T00:00`, timeZone)!,
    });
    api<Stats>(`/dashboard/stats?${month.toString()}`)
      .then(setStats)
      .catch((e) => setError(errorMessage(e)));
  }, [today, monthStart, timeZone, canSeeStats]);

  if (error) return <Alert tone="error">{error}</Alert>;

  const tasks = data
    ? todayTasks({
        fleetSize: data.fleetSize,
        departures: data.departures,
        planning,
        today: dayWindow(today),
        tomorrow: dayWindow(addDays(today, 1)),
      }).filter((t) => canManageFleet || t.id !== "first-vehicle")
    : null;

  return (
    <section className="space-y-8" aria-label="Tableau de bord">
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile
          label="En location maintenant"
          value={data ? `${data.onRentCount} / ${data.fleetSize}` : "…"}
          hint="véhicules en service"
          gauge={data && data.fleetSize > 0 ? data.onRentCount / data.fleetSize : undefined}
        />
        <Tile
          label="Départs et retours aujourd'hui"
          value={data ? `${data.departures.length} · ${data.returns.length}` : "…"}
          hint="départs · retours confirmés"
        />
        {canSeeStats && (
          <>
            <Tile
              label={`Montant réservé en ${monthName(monthStart)}`}
              value={stats ? formatCents(stats.revenueCents) : "…"}
              hint={
                stats
                  ? `${stats.bookingCount} réservation${stats.bookingCount > 1 ? "s" : ""} au départ ce mois-ci · non encaissé`
                  : undefined
              }
            />
            <Tile
              label={`Taux d'occupation en ${monthName(monthStart)}`}
              value={
                stats
                  ? stats.occupancyRate === null
                    ? "—"
                    : `${Math.round(stats.occupancyRate * 100)} %`
                  : "…"
              }
              hint="heures réservées / heures disponibles"
              gauge={stats?.occupancyRate ?? undefined}
            />
          </>
        )}
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Movements
          movements={data ? movementsOfDay(data.departures, data.returns) : null}
          timeZone={timeZone}
        />
        <div className="space-y-6">
          <Tasks tasks={tasks} timeZone={timeZone} />
          {aside}
        </div>
      </div>
    </section>
  );
}

function Tile({
  label,
  value,
  hint,
  gauge,
}: {
  label: string;
  value: string;
  hint?: string;
  /** Proportion entre 0 et 1, affichée en jauge sous le chiffre. */
  gauge?: number;
}) {
  return (
    <div className="rounded-lg border border-line/70 bg-surface px-5 py-5 shadow-card">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1.5 text-2xl font-bold tracking-[-0.03em] text-ink tabular-nums">
        {value}
      </dd>
      {gauge !== undefined && (
        <dd className="mt-3 h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
          <span
            className="block h-full rounded-full bg-brand"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, gauge)) * 100)}%` }}
          />
        </dd>
      )}
      {hint && <dd className="mt-2 text-xs text-ink-subtle">{hint}</dd>}
    </div>
  );
}

function Movements({ movements, timeZone }: { movements: Movement[] | null; timeZone: string }) {
  const departures = movements?.filter((m) => m.kind === "departure").length ?? 0;
  return (
    <Card>
      <CardHeader
        title="Mouvements du jour"
        description={
          movements && movements.length > 0
            ? `${departures} départ${departures > 1 ? "s" : ""} et ${movements.length - departures} retour${movements.length - departures > 1 ? "s" : ""}, dans l'ordre de la journée`
            : undefined
        }
      />
      <CardBody className="p-0 sm:p-0">
        {movements === null ? (
          <p className="px-5 py-4 text-sm text-ink-muted sm:px-6">Chargement…</p>
        ) : movements.length === 0 ? (
          <div className="px-5 py-10 text-center sm:px-6">
            <p className="font-medium text-ink">Aucun départ ni retour prévu aujourd'hui</p>
            <p className="mt-1 text-sm text-ink-muted">
              Les réservations qui commencent ou se terminent aujourd'hui apparaîtront ici.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-line" aria-label="Mouvements du jour">
            {movements.map(({ kind, at, booking: b }) => (
              <li key={`${kind}-${b.id}`}>
                <Link
                  href={`/pro/reservations/${b.id}`}
                  className="flex items-center gap-4 px-5 py-3.5 hover:bg-surface-muted/50 sm:px-6"
                >
                  <span className="flex w-16 shrink-0 flex-col">
                    <span className="text-sm font-semibold text-ink tabular-nums">
                      {time(at, timeZone)}
                    </span>
                    <span
                      className={cn(
                        "mt-1 inline-flex h-5 w-fit items-center rounded-full px-2 text-[11px] font-semibold",
                        kind === "departure"
                          ? "bg-brand-soft text-brand"
                          : "bg-success-soft text-success",
                      )}
                    >
                      {kind === "departure" ? "Départ" : "Retour"}
                    </span>
                  </span>
                  <VehicleSilhouette
                    category={b.vehicle.category}
                    color={b.vehicle.color}
                    className="hidden w-20 shrink-0 sm:block"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">
                      {customerName(b.customer)}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {b.vehicle.make} {b.vehicle.model} · {b.reference} ·{" "}
                      {HANDOVER_LABELS[b.handoverMode]}
                    </span>
                  </span>
                  <Plate value={b.vehicle.registration} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function Tasks({ tasks, timeZone }: { tasks: Task[] | null; timeZone: string }) {
  return (
    <Card>
      <CardHeader title="À faire" />
      <CardBody className="p-0 sm:p-0">
        {tasks === null ? (
          <p className="px-5 py-4 text-sm text-ink-muted sm:px-6">Chargement…</p>
        ) : tasks.length === 0 ? (
          <p className="px-5 py-4 text-sm text-ink-muted sm:px-6">
            Rien à préparer : aucune livraison, remise par boîte à clés ou immobilisation
            aujourd'hui, et aucun départ demain.
          </p>
        ) : (
          <ul className="divide-y divide-line" aria-label="À faire">
            {tasks.map((t) => (
              <li key={t.id}>
                <Link
                  href={t.href}
                  className="flex gap-3 px-5 py-3 hover:bg-surface-muted/50 sm:px-6"
                >
                  <span className="mt-1.5 size-2 shrink-0 rounded-full bg-brand" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-sm font-medium text-ink">{t.title}</span>
                      {t.at && (
                        <span className="shrink-0 text-xs font-semibold text-ink-muted tabular-nums">
                          {time(t.at, timeZone)}
                        </span>
                      )}
                    </span>
                    {t.detail && (
                      <span className="mt-0.5 block text-xs text-ink-muted">{t.detail}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
