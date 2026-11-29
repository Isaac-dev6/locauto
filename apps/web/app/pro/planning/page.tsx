"use client";

import Link from "next/link";
import { VehicleSilhouette } from "@/components/fleet/vehicle-silhouette";
import { useEffect, useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { BLOCK_LABELS, HANDOVER_LABELS, type Planning, type PlanningBlock } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import {
  addDays,
  dayHeader,
  formatDateTime,
  formatDayRange,
  formatLongDay,
  startOfWeek,
  todayIn,
  zonedToIso,
} from "@/lib/dates";
import { usePro } from "@/lib/pro-context";
import { formatRegistration } from "@/lib/vehicles";

/** Nombre de jours affichés : deux semaines, du lundi au dimanche. */
const DAYS = 14;

export default function PlanningPage() {
  const { can, current } = usePro();
  const timeZone = current?.organization.timezone ?? "Europe/Paris";
  const today = todayIn(timeZone);
  const [first, setFirst] = useState(() => startOfWeek(today));
  const [planning, setPlanning] = useState<Planning | null>(null);
  const [error, setError] = useState<string | null>(null);

  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => addDays(first, i)), [first]);
  const from = zonedToIso(`${first}T00:00`, timeZone)!;
  const to = zonedToIso(`${addDays(first, DAYS)}T00:00`, timeZone)!;

  useEffect(() => {
    let cancelled = false;
    setPlanning(null);
    api<Planning>(`/bookings/planning?${new URLSearchParams({ from, to }).toString()}`)
      .then((p) => {
        if (!cancelled) {
          setPlanning(p);
          setError(null);
        }
      })
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [from, to]);

  if (!can("bookings.read")) {
    return <Alert tone="error">Votre rôle ne permet pas de consulter le planning.</Alert>;
  }
  const canBook = can("bookings.manage");

  return (
    <>
      <PageHeader
        title="Planning"
        description="L'occupation de chaque véhicule, jour par jour."
        actions={
          canBook ? (
            <ButtonLink href="/pro/reservations/nouvelle">Nouvelle réservation</ButtonLink>
          ) : undefined
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-base font-medium text-ink" aria-live="polite">
          {formatDayRange(days[0]!, days[DAYS - 1]!)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => setFirst(addDays(first, -7))}>
            ← Semaine précédente
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFirst(startOfWeek(today))}
            disabled={first === startOfWeek(today)}
          >
            Aujourd'hui
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setFirst(addDays(first, 7))}>
            Semaine suivante →
          </Button>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {planning === null && !error ? (
        <p className="text-sm text-ink-muted">Chargement…</p>
      ) : planning && planning.vehicles.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong px-6 py-14 text-center">
          <p className="font-medium text-ink">Aucun véhicule en service</p>
          <p className="mt-1 text-sm text-ink-muted">
            Ajoutez vos véhicules dans la flotte : ils apparaîtront ici avec leurs réservations.
          </p>
        </div>
      ) : planning ? (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <div
                className="grid min-w-[60rem]"
                style={{
                  gridTemplateColumns: `clamp(9rem, 30vw, 14rem) repeat(${DAYS}, minmax(3.25rem, 1fr))`,
                }}
                role="grid"
                aria-label="Planning des véhicules"
              >
                <div
                  className="sticky left-0 z-20 border-b border-line bg-surface"
                  role="columnheader"
                />
                {days.map((day) => {
                  const h = dayHeader(day);
                  const weekend = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
                  return (
                    <div
                      key={day}
                      role="columnheader"
                      aria-label={formatLongDay(day)}
                      className={cn(
                        "border-b border-l border-line px-1 py-2 text-center text-xs",
                        weekend && "bg-surface-muted/60",
                      )}
                    >
                      <span className="block text-ink-muted">{h.weekday}</span>
                      <span
                        className={cn(
                          "mx-auto mt-0.5 flex size-7 items-center justify-center rounded-full text-sm font-semibold",
                          day === today ? "bg-brand text-on-brand" : "text-ink",
                        )}
                      >
                        {h.date}
                      </span>
                      {(h.date === "1" || day === days[0]) && (
                        <span className="block text-ink-subtle">{h.month}</span>
                      )}
                    </div>
                  );
                })}

                {planning.vehicles.map((vehicle) => (
                  <VehicleRow
                    key={vehicle.id}
                    vehicle={vehicle}
                    days={days}
                    today={today}
                    from={from}
                    to={to}
                    timeZone={timeZone}
                    canBook={canBook}
                    blocks={planning.blocks.filter((b) => b.vehicleId === vehicle.id)}
                  />
                ))}
              </div>
            </div>
          </Card>
          <Legend />
        </>
      ) : null}
    </>
  );
}

function VehicleRow({
  vehicle,
  days,
  today,
  from,
  to,
  timeZone,
  canBook,
  blocks,
}: {
  vehicle: Planning["vehicles"][number];
  days: string[];
  today: string;
  from: string;
  to: string;
  timeZone: string;
  canBook: boolean;
  blocks: PlanningBlock[];
}) {
  const start = Date.parse(from);
  const span = Date.parse(to) - start;
  const label = `${vehicle.make} ${vehicle.model}`;

  return (
    <>
      <div
        role="rowheader"
        className="sticky left-0 z-20 flex min-h-14 items-center gap-3 border-b border-line bg-surface px-3 py-2"
      >
        <VehicleSilhouette
          category={vehicle.category}
          color={vehicle.color}
          className="hidden w-14 shrink-0 sm:block"
        />
        <span className="flex min-w-0 flex-col">
          <Link
            href={`/pro/flotte/${vehicle.id}`}
            className="truncate text-sm font-medium text-ink underline-offset-2 hover:underline"
          >
            {label}
          </Link>
          <span className="font-mono text-xs text-ink-muted">
            {formatRegistration(vehicle.registration)}
          </span>
        </span>
      </div>
      <div
        className="relative border-b border-line"
        style={{ gridColumn: `span ${days.length}` }}
        role="row"
        aria-label={label}
      >
        {/* Cases des jours : un clic sur un jour libre ouvre une réservation préremplie. */}
        <div
          className="absolute inset-0 grid"
          style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}
        >
          {days.map((day) => {
            const weekend = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
            const cls = cn(
              "block border-l border-line",
              weekend && "bg-surface-muted/60",
              day === today && "bg-brand-soft/40",
            );
            return canBook && day >= today ? (
              <Link
                key={day}
                href={`/pro/reservations/nouvelle?vehicule=${vehicle.id}&depart=${day}`}
                className={cn(cls, "hover:bg-brand-soft focus-visible:bg-brand-soft")}
                aria-label={`Réserver ${label} à partir du ${formatLongDay(day)}`}
              />
            ) : (
              <span key={day} className={cls} />
            );
          })}
        </div>

        {/* Occupations, positionnées à l'heure près. */}
        {blocks.map((b) => {
          const left = Math.max(0, (Date.parse(b.startsAt) - start) / span);
          const right = Math.min(1, (Date.parse(b.endsAt) - start) / span);
          const title = `${b.booking ? `${b.booking.reference} · ${b.booking.customerName}` : BLOCK_LABELS[b.kind]}${b.note ? ` · ${b.note}` : ""}\n${formatDateTime(b.startsAt, timeZone)} → ${formatDateTime(b.endsAt, timeZone)}`;
          const style = {
            left: `calc(${left * 100}% + 2px)`,
            width: `calc(${(right - left) * 100}% - 4px)`,
          };
          const cls =
            "absolute top-2 bottom-2 z-10 flex min-w-0 items-center overflow-hidden rounded-md px-2 text-xs leading-tight";
          return b.booking ? (
            <Link
              key={b.id}
              href={`/pro/reservations/${b.booking.id}`}
              title={title}
              aria-label={`Réservation ${b.booking.reference}, ${b.booking.customerName}, ${HANDOVER_LABELS[b.booking.handoverMode]}, du ${formatDateTime(b.startsAt, timeZone)} au ${formatDateTime(b.endsAt, timeZone)}`}
              className={cn(cls, "bg-brand text-on-brand hover:bg-brand-hover")}
              style={style}
            >
              <span className="truncate">
                <span className="font-semibold">{b.booking.customerName}</span>{" "}
                <span className="opacity-80">{b.booking.reference}</span>
              </span>
            </Link>
          ) : (
            <span
              key={b.id}
              title={title}
              aria-label={`${BLOCK_LABELS[b.kind]}${b.note ? ` (${b.note})` : ""}, du ${formatDateTime(b.startsAt, timeZone)} au ${formatDateTime(b.endsAt, timeZone)}`}
              className={cn(cls, "border border-line-strong text-ink-muted")}
              style={{
                ...style,
                backgroundImage:
                  "repeating-linear-gradient(135deg, var(--surface-muted) 0 6px, var(--surface) 6px 12px)",
              }}
            >
              <span className="truncate">{b.note ?? BLOCK_LABELS[b.kind]}</span>
            </span>
          );
        })}
      </div>
    </>
  );
}

function Legend() {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-muted" aria-label="Légende">
      <li className="flex items-center gap-2">
        <span className="h-3 w-5 rounded-sm bg-brand" aria-hidden /> Réservation
      </li>
      <li className="flex items-center gap-2">
        <span
          className="h-3 w-5 rounded-sm border border-line-strong"
          style={{
            backgroundImage:
              "repeating-linear-gradient(135deg, var(--surface-muted) 0 3px, var(--surface) 3px 6px)",
          }}
          aria-hidden
        />
        Entretien ou indisponibilité
      </li>
      <li>Cliquez sur un jour libre pour réserver ce véhicule.</li>
    </ul>
  );
}
