"use client";

import Link from "next/link";
import { VehicleThumb } from "@/components/fleet/vehicle-silhouette";
import { type FocusEvent, type MouseEvent, useEffect, useMemo, useRef, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errorMessage } from "@/lib/api";
import { BLOCK_LABELS, HANDOVER_LABELS, type Planning, type PlanningBlock } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import {
  addDays,
  addMonths,
  dayHeader,
  daysInMonth,
  formatDateTime,
  formatDayRange,
  formatLongDay,
  formatMonth,
  startOfMonth,
  startOfWeek,
  todayIn,
  zonedToIso,
} from "@/lib/dates";
import { usePro } from "@/lib/pro-context";
import { formatRegistration } from "@/lib/vehicles";

/** Deux semaines du lundi au dimanche, ou le mois civil. */
type View = "weeks" | "month";

const VIEW_LABELS: Record<View, string> = { weeks: "2 semaines", month: "Mois" };

export default function PlanningPage() {
  const { can, current } = usePro();
  const timeZone = current?.organization.timezone ?? "Europe/Paris";
  const today = todayIn(timeZone);
  const [view, setView] = useState<View>("weeks");
  const [first, setFirst] = useState(() => startOfWeek(today));
  const [planning, setPlanning] = useState<Planning | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  const length = view === "weeks" ? 14 : daysInMonth(first);
  const days = useMemo(() => Array.from({ length }, (_, i) => addDays(first, i)), [first, length]);
  const from = zonedToIso(`${first}T00:00`, timeZone)!;
  const to = zonedToIso(`${addDays(first, length)}T00:00`, timeZone)!;
  const home = view === "weeks" ? startOfWeek(today) : startOfMonth(today);
  const shift = (n: number) =>
    setFirst(view === "weeks" ? addDays(first, 7 * n) : addMonths(first, n));
  const changeView = (next: View) => {
    setView(next);
    // On garde la période en cours de consultation : le mois du premier jour affiché, ou la
    // semaine du 1er du mois (celle du jour même si c'est le mois en cours).
    setFirst(
      next === "month"
        ? startOfMonth(first)
        : startOfWeek(first === startOfMonth(today) ? today : first),
    );
  };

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

  // En vue mois, on fait défiler la grille jusqu'à aujourd'hui (sinon caché à droite sur petit écran).
  useEffect(() => {
    const box = scroller.current;
    const cell = box?.querySelector<HTMLElement>("[data-today]");
    if (!box) return;
    box.scrollLeft = cell ? Math.max(0, cell.offsetLeft - box.clientWidth / 2) : 0;
  }, [planning, view]);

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
        <p className="text-base font-semibold text-ink first-letter:uppercase" aria-live="polite">
          {view === "month" ? formatMonth(first) : formatDayRange(days[0]!, days[length - 1]!)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="flex rounded-full bg-surface-muted p-0.5"
            role="group"
            aria-label="Période affichée"
          >
            {(Object.keys(VIEW_LABELS) as View[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => view !== v && changeView(v)}
                className={cn(
                  "h-8 rounded-full px-3.5 text-sm font-medium transition-colors",
                  view === v ? "bg-brand text-on-brand" : "text-ink-muted hover:text-ink",
                )}
              >
                {VIEW_LABELS[v]}
              </button>
            ))}
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => shift(-1)}
            aria-label={view === "weeks" ? "Semaine précédente" : "Mois précédent"}
          >
            ←
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFirst(home)}
            disabled={first === home}
          >
            Aujourd'hui
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => shift(1)}
            aria-label={view === "weeks" ? "Semaine suivante" : "Mois suivant"}
          >
            →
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
            <div className="overflow-x-auto" ref={scroller}>
              <div
                className={cn("grid", view === "weeks" ? "min-w-[60rem]" : "min-w-[80rem]")}
                style={{
                  gridTemplateColumns: `clamp(9rem, 30vw, 14rem) repeat(${length}, minmax(${view === "weeks" ? "3.25rem" : "2.25rem"}, 1fr))`,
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
                      data-today={day === today ? "" : undefined}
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
                    now={now}
                    from={from}
                    to={to}
                    timeZone={timeZone}
                    canBook={canBook}
                    blocks={planning.blocks.filter((b) => b.vehicleId === vehicle.id)}
                    onHover={setHover}
                  />
                ))}
              </div>
            </div>
          </Card>
          <Legend />
          {hover && <BlockDetail hover={hover} timeZone={timeZone} />}
        </>
      ) : null}
    </>
  );
}

function VehicleRow({
  vehicle,
  days,
  today,
  now,
  from,
  to,
  timeZone,
  canBook,
  blocks,
  onHover,
}: {
  onHover: (hover: Hover | null) => void;
  vehicle: Planning["vehicles"][number];
  days: string[];
  today: string;
  now: number;
  from: string;
  to: string;
  timeZone: string;
  canBook: boolean;
  blocks: PlanningBlock[];
}) {
  const start = Date.parse(from);
  const span = Date.parse(to) - start;
  const label = `${vehicle.make} ${vehicle.model}`;
  const nowAt = (now - start) / span;

  return (
    <>
      <div
        role="rowheader"
        className="sticky left-0 z-20 flex min-h-14 items-center gap-3 border-b border-line bg-surface px-3 py-2"
      >
        <VehicleThumb
          category={vehicle.category}
          color={vehicle.color}
          vehicleId={vehicle.id}
          photoId={vehicle.coverPhotoId}
          className="hidden w-[4.5rem] shrink-0 sm:block"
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

        {/* Trait « maintenant », à la minute près. */}
        {nowAt >= 0 && nowAt < 1 && (
          <span
            className="pointer-events-none absolute inset-y-0 z-[15] w-0.5 -translate-x-1/2 bg-brand"
            style={{ left: `${nowAt * 100}%` }}
            data-testid="maintenant"
            aria-hidden
          />
        )}

        {/* Occupations, positionnées à l'heure près. */}
        {blocks.map((b) => {
          const ongoing = Date.parse(b.startsAt) <= now && now < Date.parse(b.endsAt);
          const left = Math.max(0, (Date.parse(b.startsAt) - start) / span);
          const right = Math.min(1, (Date.parse(b.endsAt) - start) / span);
          const style = {
            left: `calc(${left * 100}% + 2px)`,
            width: `calc(${(right - left) * 100}% - 4px)`,
          };
          const cls =
            "absolute top-2.5 bottom-2.5 z-10 flex min-w-0 items-center gap-2 overflow-hidden rounded-[10px] px-1.5 text-xs leading-tight";
          const hoverProps = {
            onMouseEnter: (e: MouseEvent<HTMLElement>) =>
              onHover({ block: b, vehicle: label, rect: e.currentTarget.getBoundingClientRect() }),
            onMouseLeave: () => onHover(null),
            onFocus: (e: FocusEvent<HTMLElement>) =>
              onHover({ block: b, vehicle: label, rect: e.currentTarget.getBoundingClientRect() }),
            onBlur: () => onHover(null),
          };
          return b.booking ? (
            <Link
              key={b.id}
              href={`/pro/reservations/${b.booking.id}`}
              aria-label={`Réservation ${b.booking.reference}, ${b.booking.customerName}, ${HANDOVER_LABELS[b.booking.handoverMode]}, du ${formatDateTime(b.startsAt, timeZone)} au ${formatDateTime(b.endsAt, timeZone)}${ongoing ? ", en cours" : ""}`}
              className={cn(
                cls,
                "bg-brand text-on-brand hover:bg-brand-hover",
                ongoing && "ring-2 ring-brand/35 ring-offset-2 ring-offset-surface",
              )}
              style={style}
              {...hoverProps}
            >
              <span
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-white/20 text-[10px] font-bold"
                aria-hidden
              >
                {initials(b.booking.customerName)}
              </span>
              <span className="truncate">
                <span className="font-semibold">{b.booking.customerName}</span>{" "}
                <span className="opacity-75">{b.booking.reference}</span>
              </span>
            </Link>
          ) : (
            <span
              key={b.id}
              tabIndex={0}
              aria-label={`${BLOCK_LABELS[b.kind]}${b.note ? ` (${b.note})` : ""}, du ${formatDateTime(b.startsAt, timeZone)} au ${formatDateTime(b.endsAt, timeZone)}`}
              className={cn(cls, "border border-warning/35 px-2.5 font-semibold text-warning")}
              style={{
                ...style,
                backgroundImage:
                  "repeating-linear-gradient(135deg, var(--warning-soft) 0 6px, var(--surface) 6px 12px)",
              }}
              {...hoverProps}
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
          className="h-3 w-5 rounded-sm border border-warning/35"
          style={{
            backgroundImage:
              "repeating-linear-gradient(135deg, var(--warning-soft) 0 3px, var(--surface) 3px 6px)",
          }}
          aria-hidden
        />
        Entretien ou indisponibilité
      </li>
      <li className="flex items-center gap-2">
        <span
          className="h-3 w-5 rounded-sm bg-brand ring-2 ring-brand/35 ring-offset-2 ring-offset-surface"
          aria-hidden
        />
        Location en cours
      </li>
      <li className="flex items-center gap-2">
        <span className="h-3.5 w-0.5 bg-brand" aria-hidden /> Maintenant
      </li>
      <li>Cliquez sur un jour libre pour réserver ce véhicule.</li>
    </ul>
  );
}

/** Heure courante, rafraîchie chaque minute pour faire avancer le trait « maintenant ». */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

interface Hover {
  block: PlanningBlock;
  vehicle: string;
  rect: DOMRect;
}

/** « LD » pour « Léa Durand ». */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** Détail d'une occupation au survol ou au focus clavier, affiché sous la pastille. */
function BlockDetail({ hover, timeZone }: { hover: Hover; timeZone: string }) {
  const { block: b, vehicle, rect } = hover;
  const width = 272;
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8);
  const below = rect.bottom + 8 + 180 < window.innerHeight;
  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 grid gap-2 rounded-[14px] border border-line bg-surface p-3.5 text-[13px] shadow-pop"
      style={{
        width,
        left,
        ...(below ? { top: rect.bottom + 8 } : { bottom: window.innerHeight - rect.top + 8 }),
      }}
    >
      <p className="font-semibold text-ink">
        {b.booking
          ? `${b.booking.customerName} · ${b.booking.reference}`
          : (b.note ?? BLOCK_LABELS[b.kind])}
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-ink-muted">Véhicule</dt>
        <dd className="text-right font-medium text-ink">{vehicle}</dd>
        <dt className="text-ink-muted">{b.booking ? "Départ" : "Début"}</dt>
        <dd className="text-right font-medium text-ink">{formatDateTime(b.startsAt, timeZone)}</dd>
        <dt className="text-ink-muted">{b.booking ? "Retour" : "Fin"}</dt>
        <dd className="text-right font-medium text-ink">{formatDateTime(b.endsAt, timeZone)}</dd>
        <dt className="text-ink-muted">{b.booking ? "Remise" : "Type"}</dt>
        <dd className="text-right font-medium text-ink">
          {b.booking ? HANDOVER_LABELS[b.booking.handoverMode] : BLOCK_LABELS[b.kind]}
        </dd>
      </dl>
    </div>
  );
}
