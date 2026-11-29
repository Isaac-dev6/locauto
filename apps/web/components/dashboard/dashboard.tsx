"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Plate } from "@/components/fleet/plate";
import { VehicleSilhouette } from "@/components/fleet/vehicle-silhouette";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { HANDOVER_LABELS, type Booking } from "@/lib/bookings";
import { customerName } from "@/lib/customers";
import { addDays, todayIn, zonedToIso } from "@/lib/dates";
import { formatCents } from "@/lib/money";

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
export function Dashboard({ timeZone, canSeeStats }: { timeZone: string; canSeeStats: boolean }) {
  const today = todayIn(timeZone);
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

  return (
    <section className="space-y-6" aria-label="Tableau de bord">
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="En location maintenant"
          value={data ? `${data.onRentCount} / ${data.fleetSize}` : "…"}
          hint="véhicules en service"
        />
        <Tile
          label="Départs et retours aujourd'hui"
          value={data ? `${data.departures.length} · ${data.returns.length}` : "…"}
          hint="départs · retours"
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
            />
          </>
        )}
      </dl>

      <div className="grid gap-6 lg:grid-cols-2">
        <Movements
          title="Départs du jour"
          empty="Aucun départ prévu aujourd'hui."
          bookings={data?.departures ?? null}
          at={(b) => time(b.startsAt, timeZone)}
        />
        <Movements
          title="Retours du jour"
          empty="Aucun retour prévu aujourd'hui."
          bookings={data?.returns ?? null}
          at={(b) => time(b.endsAt, timeZone)}
        />
      </div>
    </section>
  );
}

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-line/70 bg-surface px-5 py-5 shadow-card">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="mt-1.5 text-2xl font-bold tracking-[-0.03em] text-ink tabular-nums">
        {value}
      </dd>
      {hint && <dd className="mt-0.5 text-xs text-ink-subtle">{hint}</dd>}
    </div>
  );
}

function Movements({
  title,
  empty,
  bookings,
  at,
}: {
  title: string;
  empty: string;
  bookings: Booking[] | null;
  at: (b: Booking) => string;
}) {
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody className="p-0">
        {bookings === null ? (
          <p className="px-5 py-4 text-sm text-ink-muted">Chargement…</p>
        ) : bookings.length === 0 ? (
          <p className="px-5 py-4 text-sm text-ink-muted">{empty}</p>
        ) : (
          <ul className="divide-y divide-line" aria-label={title}>
            {bookings.map((b) => (
              <li key={b.id}>
                <Link
                  href={`/pro/reservations/${b.id}`}
                  className="flex items-center gap-4 px-5 py-3 hover:bg-surface-muted/50"
                >
                  <span className="w-12 shrink-0 text-sm font-semibold text-ink tabular-nums">
                    {at(b)}
                  </span>
                  <VehicleSilhouette
                    category={b.vehicle.category}
                    color={b.vehicle.color}
                    className="hidden w-16 shrink-0 sm:block"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">
                      {customerName(b.customer)}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {b.reference} · {HANDOVER_LABELS[b.handoverMode]}
                      {b.deliveryAddress ? ` · ${b.deliveryAddress}` : ""}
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
