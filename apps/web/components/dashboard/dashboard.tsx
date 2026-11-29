"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { Plate } from "@/components/fleet/plate";
import {
  VehiclePicture,
  VehicleSilhouette,
  VehicleThumb,
} from "@/components/fleet/vehicle-silhouette";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { HANDOVER_LABELS, type Booking, type Planning } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { customerName } from "@/lib/customers";
import { addDays, todayIn, zonedToIso } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import {
  type Movement,
  type Task,
  dayTimeline,
  localHour,
  movementsOfDay,
  todayTasks,
} from "@/lib/today";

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
  const now = useNow();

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

  const movements = data ? movementsOfDay(data.departures, data.returns) : null;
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
    <section className="space-y-6" aria-label="Tableau de bord">
      <DayBand
        data={data}
        stats={canSeeStats ? stats : undefined}
        month={monthName(monthStart)}
        movements={movements}
        timeZone={timeZone}
        now={now}
      />

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <Movements movements={movements} timeZone={timeZone} />
        <div className="space-y-6">
          <Tasks tasks={tasks} timeZone={timeZone} />
          {aside}
        </div>
      </div>
    </section>
  );
}

/** Heure courante, rafraîchie chaque minute (trait « maintenant », mouvements passés). */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? "s" : ""}`;

/**
 * Bandeau « la journée » : le nombre de mouvements, les indicateurs, et la frise horaire où chaque
 * départ et retour est posé à son heure avec sa voiture.
 */
function DayBand({
  data,
  stats,
  month,
  movements,
  timeZone,
  now,
}: {
  data: Today | null;
  /** `undefined` quand le rôle ne voit pas les indicateurs du mois. */
  stats: Stats | null | undefined;
  month: string;
  movements: Movement[] | null;
  timeZone: string;
  now: number;
}) {
  const count = movements?.length ?? 0;
  const departures = movements?.filter((m) => m.kind === "departure").length ?? 0;
  const next = movements?.find((m) => Date.parse(m.at) > now);
  const timeline = movements && movements.length > 0 ? dayTimeline(movements, timeZone) : null;
  const span = timeline ? timeline.end - timeline.start : 1;
  const at = (hour: number) => `${((hour - (timeline?.start ?? 0)) / span) * 100}%`;
  const nowHour = localHour(new Date(now).toISOString(), timeZone);
  const hours = timeline
    ? Array.from({ length: Math.floor(span / 2) + 1 }, (_, i) => timeline.start + 1 + i * 2).filter(
        (h) => h < timeline.end,
      )
    : [];

  return (
    <div className="overflow-hidden rounded-[20px] bg-deep px-5 pt-5 pb-4 text-on-deep sm:px-7 sm:pt-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
        <div className="min-w-0">
          <p className="font-display text-[2rem] leading-none font-extrabold tracking-[-0.04em] sm:text-[2.75rem]">
            {movements === null ? (
              "…"
            ) : count === 0 ? (
              <>
                Journée <span className="text-deep-accent">calme</span>
              </>
            ) : (
              <>
                {plural(count, "mouvement")} <span className="text-deep-accent">aujourd'hui</span>
              </>
            )}
          </p>
          <p className="mt-2 text-sm text-deep-muted">
            {movements === null
              ? "Chargement…"
              : count === 0
                ? "Aucune voiture ne part ni ne revient aujourd'hui."
                : `${plural(departures, "départ")}, ${plural(count - departures, "retour")}${
                    next
                      ? ` · prochain : ${next.kind === "departure" ? "départ" : "retour"} à ${time(next.at, timeZone)}`
                      : " · tous passés"
                  }`}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-4">
          <Kpi
            label="en location maintenant"
            value={data ? `${data.onRentCount} / ${data.fleetSize}` : "…"}
            gauge={data && data.fleetSize > 0 ? data.onRentCount / data.fleetSize : undefined}
          />
          {stats !== undefined && (
            <>
              <Kpi
                label={`occupation en ${month}`}
                value={
                  stats
                    ? stats.occupancyRate === null
                      ? "—"
                      : `${Math.round(stats.occupancyRate * 100)} %`
                    : "…"
                }
                gauge={stats?.occupancyRate ?? undefined}
              />
              <Kpi
                label={`réservé en ${month}`}
                value={stats ? formatCents(stats.revenueCents) : "…"}
                hint={
                  stats
                    ? `${stats.bookingCount} réservation${stats.bookingCount > 1 ? "s" : ""} au départ ce mois-ci · non encaissé`
                    : undefined
                }
              />
            </>
          )}
        </dl>
      </div>

      {timeline && (
        <div
          className="relative mt-5 hidden h-[8.25rem] border-t border-deep-line md:block"
          role="list"
          aria-label="Frise de la journée"
        >
          {hours.map((h) => (
            <span key={h} aria-hidden>
              <span
                className="absolute top-1.5 -translate-x-1/2 text-[11px] text-deep-muted tabular-nums"
                style={{ left: at(h) }}
              >
                {h} h
              </span>
              <span className="absolute top-6 bottom-0 w-px bg-deep-line" style={{ left: at(h) }} />
            </span>
          ))}
          {nowHour >= timeline.start && nowHour < timeline.end && (
            <span
              className="absolute top-5 bottom-0 w-0.5 bg-deep-accent"
              style={{ left: at(nowHour) }}
              aria-hidden
            >
              <span className="absolute -top-4 left-1.5 text-[11px] font-bold whitespace-nowrap text-deep-accent">
                Maintenant
              </span>
            </span>
          )}
          {timeline.items.map(({ movement: m, hour, lane, alignEnd: right }) => {
            const past = Date.parse(m.at) <= now;
            const departure = m.kind === "departure";
            return (
              <Link
                key={`${m.kind}-${m.booking.id}`}
                role="listitem"
                href={`/pro/reservations/${m.booking.id}`}
                className={cn(
                  "absolute flex items-center gap-2 rounded-[12px] border border-deep-line bg-white/5 py-1 pr-2.5 pl-1 text-xs whitespace-nowrap hover:bg-white/10",
                  past && "opacity-55",
                )}
                style={{
                  top: `${2.25 + lane * 1.95}rem`,
                  ...(right
                    ? { right: `calc(100% - ${at(hour)} - 12px)` }
                    : { left: `calc(${at(hour)} - 12px)` }),
                }}
              >
                <ChipVehicle vehicle={m.booking.vehicle} />
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    departure ? "text-deep-accent" : "text-[#8fdcae]",
                  )}
                >
                  {time(m.at, timeZone)}
                </span>
                <span className="font-semibold">
                  {departure ? HANDOVER_SHORT[m.booking.handoverMode] : "Retour"} ·{" "}
                  {shortName(m.booking.customer)}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

const HANDOVER_SHORT: Record<Booking["handoverMode"], string> = {
  agency: "Départ",
  delivery: "Livraison",
  self_service: "Boîte à clés",
};

/** « Hugo M. », ou le nom de la société. */
function shortName(c: Booking["customer"]): string {
  if (c.companyName) return c.companyName;
  return `${c.firstName} ${c.lastName.charAt(0)}.`;
}

function Kpi({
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
    <div className="flex flex-col">
      <dd className="order-1 font-display text-[1.75rem] leading-none font-bold tracking-[-0.03em] tabular-nums">
        {value}
      </dd>
      <dt className="order-2 mt-1.5 text-xs text-deep-muted">{label}</dt>
      {gauge !== undefined && (
        <dd className="order-3 mt-2 h-1 w-28 overflow-hidden rounded-full bg-deep-line" aria-hidden>
          <span
            className="block h-full rounded-full bg-deep-accent"
            style={{ width: `${Math.round(Math.min(1, Math.max(0, gauge)) * 100)}%` }}
          />
        </dd>
      )}
      {hint && <dd className="order-4 mt-1 max-w-[16rem] text-[11px] text-deep-muted">{hint}</dd>}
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
            ? `${plural(departures, "départ")} et ${plural(movements.length - departures, "retour")}, dans l'ordre de la journée`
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
            {movements.map(({ kind, at, booking: b }) => {
              return (
                <li key={`${kind}-${b.id}`}>
                  <Link
                    href={`/pro/reservations/${b.id}`}
                    className="flex items-center gap-4 px-5 py-3.5 hover:bg-surface-muted/60 sm:px-6"
                  >
                    <span className="flex w-16 shrink-0 flex-col">
                      <span className="text-sm font-bold text-ink tabular-nums">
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
                    <VehicleThumb
                      category={b.vehicle.category}
                      color={b.vehicle.color}
                      vehicleId={b.vehicle.id}
                      photoId={b.vehicle.coverPhotoId}
                      className="hidden w-24 shrink-0 sm:block"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-ink">
                        {customerName(b.customer)}
                      </span>
                      <span className="block truncate text-xs text-ink-muted">
                        {b.vehicle.make} {b.vehicle.model} · {HANDOVER_LABELS[b.handoverMode]}
                        {b.deliveryAddress ? ` · ${b.deliveryAddress}` : ""} · {b.reference}
                      </span>
                    </span>
                    <Plate value={b.vehicle.registration} />
                  </Link>
                </li>
              );
            })}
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

/** Voiture d'une étiquette de la frise : sa photo en petit, ou sa silhouette. */
function ChipVehicle({ vehicle }: { vehicle: Booking["vehicle"] }) {
  const drawing = (
    <VehicleSilhouette category={vehicle.category} color={vehicle.color} className="w-11" />
  );
  if (!vehicle.coverPhotoId) return drawing;
  return (
    <VehiclePicture
      vehicleId={vehicle.id}
      photoId={vehicle.coverPhotoId}
      className="h-6 w-11 rounded-[8px] object-cover"
      fallback={drawing}
    />
  );
}
