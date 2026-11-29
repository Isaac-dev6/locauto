"use client";

import { useEffect, useState } from "react";
import { BookingList } from "@/components/bookings/booking-list";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { ButtonLink } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import type { Booking } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { usePro } from "@/lib/pro-context";

type Scope = "upcoming" | "past" | "cancelled";

const SCOPES: Array<[Scope, string]> = [
  ["upcoming", "À venir et en cours"],
  ["past", "Terminées"],
  ["cancelled", "Annulées"],
];

const EMPTY: Record<Scope, string> = {
  upcoming: "Aucune réservation à venir",
  past: "Aucune réservation terminée",
  cancelled: "Aucune réservation annulée",
};

export default function BookingsPage() {
  const { can, current } = usePro();
  const [scope, setScope] = useState<Scope>("upcoming");
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBookings(null);
    api<Booking[]>(`/bookings?scope=${scope}`)
      .then((list) => {
        if (!cancelled) {
          setBookings(list);
          setError(null);
        }
      })
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [scope]);

  if (!can("bookings.read")) {
    return <Alert tone="error">Votre rôle ne permet pas de consulter les réservations.</Alert>;
  }
  const timeZone = current?.organization.timezone ?? "Europe/Paris";

  return (
    <>
      <PageHeader
        title="Réservations"
        description="Les locations prises au comptoir, par téléphone ou par e-mail."
        actions={
          can("bookings.manage") ? (
            <ButtonLink href="/pro/reservations/nouvelle">Nouvelle réservation</ButtonLink>
          ) : undefined
        }
      />

      <div
        className="mb-4 inline-flex rounded-md border border-line bg-surface p-0.5"
        role="tablist"
        aria-label="Période"
      >
        {SCOPES.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={scope === value}
            onClick={() => setScope(value)}
            className={cn(
              "h-8 rounded-[5px] px-3 text-sm transition-colors",
              scope === value
                ? "bg-surface-muted font-medium text-ink"
                : "text-ink-muted hover:text-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {bookings === null && !error ? (
        <p className="text-sm text-ink-muted">Chargement…</p>
      ) : bookings && bookings.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong px-6 py-14 text-center">
          <p className="font-medium text-ink">{EMPTY[scope]}</p>
          {scope === "upcoming" && (
            <p className="mt-1 text-sm text-ink-muted">
              Chaque réservation bloque le véhicule sur sa période : impossible de le louer deux
              fois.
            </p>
          )}
        </div>
      ) : bookings ? (
        <BookingList bookings={bookings} timeZone={timeZone} />
      ) : null}
      {bookings && bookings.length === 500 && (
        <p className="mt-3 text-sm text-ink-muted">
          Seules les 500 premières réservations sont affichées.
        </p>
      )}
    </>
  );
}
