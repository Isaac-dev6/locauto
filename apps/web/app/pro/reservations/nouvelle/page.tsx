"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BookingWizard } from "@/components/bookings/booking-wizard";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { TextLink } from "@/components/ui/text-link";
import { api, errorMessage } from "@/lib/api";
import type { Booking, BookingSettings } from "@/lib/bookings";
import { usePro } from "@/lib/pro-context";

export default function NewBookingPage() {
  return (
    <Suspense>
      <NewBooking />
    </Suspense>
  );
}

function NewBooking() {
  const router = useRouter();
  const params = useSearchParams();
  const { can, current } = usePro();
  const [settings, setSettings] = useState<BookingSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<BookingSettings>("/bookings/settings")
      .then(setSettings)
      .catch((e) => setError(errorMessage(e)));
  }, []);

  if (!can("bookings.manage")) {
    return <Alert tone="error">Votre rôle ne permet pas de créer des réservations.</Alert>;
  }

  return (
    <div className="mx-auto max-w-5xl">
      <p className="mb-3 text-sm">
        <TextLink href="/pro/reservations">← Réservations</TextLink>
      </p>
      <PageHeader
        title="Nouvelle réservation"
        description="Le véhicule est bloqué dès l'enregistrement : personne d'autre ne pourra le louer sur ces dates."
      />
      {error && <Alert tone="error">{error}</Alert>}
      {settings && current && (
        <BookingWizard
          settings={settings}
          timeZone={current.organization.timezone}
          canCreateCustomer={can("customers.manage")}
          initialCustomerId={params.get("client") ?? undefined}
          initialVehicleId={params.get("vehicule") ?? undefined}
          initialDay={params.get("depart") ?? undefined}
          onCancel={() => router.push("/pro/reservations")}
          onSubmit={async (payload) => {
            const created = await api<Booking>("/bookings", { method: "POST", body: payload });
            router.push(`/pro/reservations/${created.id}?nouvelle=1`);
          }}
        />
      )}
    </div>
  );
}
