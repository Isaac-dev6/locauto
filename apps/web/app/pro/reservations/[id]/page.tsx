"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { BookingForm } from "@/components/bookings/booking-form";
import { Plate } from "@/components/fleet/plate";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { api, errorMessage } from "@/lib/api";
import {
  HANDOVER_DESCRIPTIONS,
  HANDOVER_LABELS,
  type Booking,
  type BookingSettings,
} from "@/lib/bookings";
import { customerName, formatPhone } from "@/lib/customers";
import { formatDateTime, formatDuration } from "@/lib/dates";
import { formatCents } from "@/lib/money";
import { usePro } from "@/lib/pro-context";

export default function BookingPage() {
  return (
    <Suspense>
      <BookingDetail />
    </Suspense>
  );
}

function BookingDetail() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const { can, current } = usePro();
  const canManage = can("bookings.manage");
  const [booking, setBooking] = useState<Booking | null>(null);
  const [settings, setSettings] = useState<BookingSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    params.get("nouvelle")
      ? "Réservation enregistrée : le véhicule est bloqué sur cette période."
      : null,
  );

  const load = useCallback(async () => {
    try {
      setBooking(await api<Booking>(`/bookings/${id}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <>
        <Alert tone="error">{error}</Alert>
        <p className="mt-4 text-sm">
          <TextLink href="/pro/reservations">← Retour aux réservations</TextLink>
        </p>
      </>
    );
  }
  if (!booking || !current) return <p className="text-sm text-ink-muted">Chargement…</p>;

  const timeZone = current.organization.timezone;
  const cancelled = booking.status === "cancelled";
  const editable = canManage && !cancelled;

  async function startEditing() {
    setNotice(null);
    try {
      setSettings(settings ?? (await api<BookingSettings>("/bookings/settings")));
      setEditing(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-3 text-sm">
        <TextLink href="/pro/reservations">← Réservations</TextLink>
      </p>
      <PageHeader
        title={`Réservation ${booking.reference}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {cancelled ? (
              <Badge>Annulée le {formatDateTime(booking.cancelledAt!, timeZone)}</Badge>
            ) : (
              <Badge tone="brand">Confirmée</Badge>
            )}
            <span>{HANDOVER_LABELS[booking.handoverMode]}</span>
          </span>
        }
        actions={
          editable && !editing ? (
            <Button variant="secondary" onClick={() => void startEditing()}>
              Modifier
            </Button>
          ) : undefined
        }
      />

      {notice && (
        <Alert tone="success" className="mb-6">
          {notice}
        </Alert>
      )}

      {editing && settings ? (
        <Card>
          <CardBody className="sm:p-8">
            <BookingForm
              booking={booking}
              settings={settings}
              timeZone={timeZone}
              submitLabel="Enregistrer"
              onCancel={() => setEditing(false)}
              onSubmit={async (payload) => {
                const updated = await api<Booking>(`/bookings/${booking.id}`, {
                  method: "PATCH",
                  body: payload,
                });
                setBooking(updated);
                setEditing(false);
                setNotice("Modifications enregistrées.");
              }}
            />
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardBody className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="rounded-lg border border-line-strong bg-surface-muted px-5 py-4 text-center">
                <p className="text-xs font-medium tracking-wide text-ink-muted uppercase">
                  Code de réservation
                </p>
                <p
                  className="mt-1 font-mono text-2xl font-semibold tracking-[0.12em] text-ink"
                  data-testid="booking-reference"
                >
                  {booking.reference}
                </p>
              </div>
              <p className="text-sm text-ink-muted">
                {booking.handoverMode === "self_service"
                  ? "Remise autonome : communiquez ce code au client. Il le présentera pour récupérer les clés sans agent."
                  : "Ce code identifie la réservation : le client peut le donner au comptoir ou au téléphone."}
              </p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Location" />
            <CardBody>
              <dl className="grid gap-x-6 gap-y-5 text-sm sm:grid-cols-2">
                <Item label="Départ" value={formatDateTime(booking.startsAt, timeZone)} />
                <Item label="Retour" value={formatDateTime(booking.endsAt, timeZone)} />
                <Item label="Durée" value={formatDuration(booking.startsAt, booking.endsAt)} />
                <div>
                  <dt className="text-ink-subtle">Véhicule</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-2">
                    <Plate value={booking.vehicle.registration} />
                    <Link
                      href={`/pro/flotte/${booking.vehicle.id}`}
                      className="text-ink underline-offset-2 hover:underline"
                    >
                      {booking.vehicle.make} {booking.vehicle.model}
                    </Link>
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-subtle">Client</dt>
                  <dd className="mt-0.5">
                    <Link
                      href={`/pro/clients/${booking.customer.id}`}
                      className="font-medium text-ink underline-offset-2 hover:underline"
                    >
                      {customerName(booking.customer)}
                    </Link>
                    <span className="block text-ink-muted">
                      {[formatPhone(booking.customer.phone), booking.customer.email]
                        .filter(Boolean)
                        .join(" · ") || "Coordonnées non renseignées"}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-subtle">Remise du véhicule</dt>
                  <dd className="mt-0.5 text-ink">{HANDOVER_LABELS[booking.handoverMode]}</dd>
                  <dd className="text-ink-muted">
                    {booking.deliveryAddress ?? HANDOVER_DESCRIPTIONS[booking.handoverMode]}
                  </dd>
                </div>
              </dl>
              {booking.notes && (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="text-sm text-ink-subtle">Notes internes</p>
                  <p className="mt-1 text-sm whitespace-pre-line text-ink">{booking.notes}</p>
                </div>
              )}
              {booking.cancellationReason && (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="text-sm text-ink-subtle">Motif d'annulation</p>
                  <p className="mt-1 text-sm text-ink">{booking.cancellationReason}</p>
                </div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader
              title="Montant"
              description="Montant convenu avec le client. Le paiement en ligne arrivera dans une étape ultérieure : rien n'est encaissé ici."
            />
            <CardBody>
              <dl className="space-y-2 text-sm">
                <Row label="Location" value={formatCents(booking.rentalPriceCents)} />
                {booking.handoverMode === "delivery" && (
                  <Row label="Frais de livraison" value={formatCents(booking.deliveryFeeCents)} />
                )}
                <div className="flex justify-between border-t border-line pt-2 text-base font-semibold text-ink">
                  <dt>Total TTC</dt>
                  <dd className="tabular-nums">{formatCents(booking.totalCents)}</dd>
                </div>
              </dl>
            </CardBody>
          </Card>

          {editable && (
            <CancelCard
              onCancel={async (reason) => {
                const updated = await api<Booking>(`/bookings/${booking.id}/cancel`, {
                  method: "POST",
                  body: { reason },
                });
                setBooking(updated);
                setNotice(
                  "Réservation annulée : le véhicule est de nouveau libre sur cette période.",
                );
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-ink-subtle">{label}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-ink-muted">
      <dt>{label}</dt>
      <dd className="tabular-nums text-ink">{value}</dd>
    </div>
  );
}

function CancelCard({ onCancel }: { onCancel: (reason: string | null) => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onCancel(reason.trim() || null);
      setConfirming(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Annuler la réservation"
        description="Le véhicule redevient libre sur cette période. La réservation reste consultable dans les annulées. Aucun remboursement n'est déclenché automatiquement."
      />
      <CardBody className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {confirming ? (
          <>
            <TextField
              label="Motif (facultatif)"
              name="reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="ex. Client empêché"
            />
            <div className="flex flex-wrap gap-3">
              <Button variant="danger" loading={busy} onClick={() => void run()}>
                Confirmer l'annulation
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                Garder la réservation
              </Button>
            </div>
          </>
        ) : (
          <Button variant="danger" onClick={() => setConfirming(true)}>
            Annuler la réservation
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
