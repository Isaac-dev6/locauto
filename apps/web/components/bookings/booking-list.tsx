import Link from "next/link";
import { Plate } from "@/components/fleet/plate";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { HANDOVER_LABELS, type Booking } from "@/lib/bookings";
import { customerName } from "@/lib/customers";
import { formatDateTime } from "@/lib/dates";
import { formatCents } from "@/lib/money";

/** Liste compacte de réservations (page Réservations, fiches client et véhicule). */
export function BookingList({
  bookings,
  timeZone,
  label = "Réservations",
}: {
  bookings: Booking[];
  timeZone: string;
  label?: string;
}) {
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y divide-line" aria-label={label}>
        {bookings.map((b) => (
          <li key={b.id}>
            <Link
              href={`/pro/reservations/${b.id}`}
              className="grid gap-x-6 gap-y-1 px-5 py-3.5 hover:bg-surface-muted/50 md:grid-cols-[7rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.2fr)_6rem] md:items-center"
            >
              <span className="font-mono text-sm font-semibold tracking-wide text-ink">
                {b.reference}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm text-ink">
                  {formatDateTime(b.startsAt, timeZone)}
                </span>
                <span className="block truncate text-sm text-ink-muted">
                  → {formatDateTime(b.endsAt, timeZone)}
                </span>
              </span>
              <span className="flex min-w-0 items-center gap-2">
                <Plate value={b.vehicle.registration} />
                <span className="truncate text-sm text-ink-muted">
                  {b.vehicle.make} {b.vehicle.model}
                </span>
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-ink">
                  {customerName(b.customer)}
                </span>
                <span className="block truncate text-sm text-ink-muted">
                  {HANDOVER_LABELS[b.handoverMode]}
                </span>
              </span>
              <span className="text-sm text-ink tabular-nums md:text-right">
                {b.status === "cancelled" ? <Badge>Annulée</Badge> : formatCents(b.totalCents)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}
