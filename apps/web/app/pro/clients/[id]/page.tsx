"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { BookingList } from "@/components/bookings/booking-list";
import { PageHeader } from "@/components/layout/page-header";
import { CustomerForm } from "@/components/customers/customer-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { api, errorMessage } from "@/lib/api";
import type { Booking } from "@/lib/bookings";
import {
  ageFrom,
  customerName,
  formatCalendarDate,
  formatPhone,
  licenseYears,
  type Customer,
} from "@/lib/customers";
import { usePro } from "@/lib/pro-context";

const NONE = "Non renseigné";

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { can, current } = usePro();
  const canManage = can("customers.manage");
  const canReadBookings = can("bookings.read");
  const [bookings, setBookings] = useState<Booking[] | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setCustomer(await api<Customer>(`/customers/${id}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!canReadBookings) return;
    api<Booking[]>(`/bookings?scope=all&customerId=${id}`)
      .then(setBookings)
      .catch(() => setBookings(null));
  }, [id, canReadBookings]);

  if (error) {
    return (
      <>
        <Alert tone="error">{error}</Alert>
        <p className="mt-4 text-sm">
          <TextLink href="/pro/clients">← Retour aux clients</TextLink>
        </p>
      </>
    );
  }
  if (!customer) return <p className="text-sm text-ink-muted">Chargement…</p>;

  const archived = customer.archivedAt !== null;
  const age = ageFrom(customer.birthDate);
  const years = licenseYears(customer.licenseIssuedOn);
  const address = [
    customer.addressLine,
    [customer.postalCode, customer.city].filter(Boolean).join(" "),
    customer.country !== "FR" ? customer.country : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-3 text-sm">
        <TextLink href="/pro/clients">← Clients</TextLink>
      </p>
      <PageHeader
        title={customerName(customer)}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {customer.companyName && <span>{customer.companyName}</span>}
            {archived && <Badge>Archivé</Badge>}
          </span>
        }
        actions={
          canManage && !editing ? (
            <Button
              variant="secondary"
              onClick={() => {
                setNotice(null);
                setEditing(true);
              }}
            >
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

      {editing ? (
        <Card>
          <CardBody className="sm:p-8">
            <CustomerForm
              customer={customer}
              submitLabel="Enregistrer"
              onCancel={() => setEditing(false)}
              onSubmit={async (payload) => {
                const updated = await api<Customer>(`/customers/${customer.id}`, {
                  method: "PATCH",
                  body: payload,
                });
                setCustomer(updated);
                setEditing(false);
                setNotice("Modifications enregistrées.");
              }}
            />
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Coordonnées" />
            <CardBody>
              <dl className="grid gap-x-6 gap-y-5 text-sm sm:grid-cols-2">
                <Item label="E-mail" value={customer.email ?? NONE} />
                <Item label="Téléphone" value={formatPhone(customer.phone) ?? NONE} />
                <Item label="Adresse" value={address || "Non renseignée"} />
                <Item
                  label="Date de naissance"
                  value={
                    customer.birthDate
                      ? `${formatCalendarDate(customer.birthDate)} (${age} ans)`
                      : "Non renseignée"
                  }
                />
              </dl>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Permis de conduire" />
            <CardBody>
              <dl className="grid gap-x-6 gap-y-5 text-sm sm:grid-cols-3">
                <Item label="Numéro" value={customer.licenseNumber ?? NONE} />
                <Item
                  label="Obtenu le"
                  value={
                    customer.licenseIssuedOn
                      ? `${formatCalendarDate(customer.licenseIssuedOn)} (${years} an${years === 1 ? "" : "s"})`
                      : "Non renseigné"
                  }
                />
                <Item label="Pays" value={customer.licenseCountry ?? NONE} />
              </dl>
              <p className="mt-5 text-sm text-ink-muted">
                La vérification du permis original reste à faire au comptoir. Le contrôle en ligne
                et la photo du permis arriveront avec les contrats.
              </p>
            </CardBody>
          </Card>

          {customer.notes && (
            <Card>
              <CardHeader title="Notes internes" />
              <CardBody>
                <p className="text-sm whitespace-pre-line text-ink">{customer.notes}</p>
              </CardBody>
            </Card>
          )}

          {canReadBookings && (
            <section className="space-y-3" aria-labelledby="customer-bookings">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="customer-bookings" className="text-base font-semibold text-ink">
                  Réservations
                </h2>
                {can("bookings.manage") && !archived && (
                  <ButtonLink
                    href={`/pro/reservations/nouvelle?client=${customer.id}`}
                    variant="secondary"
                    size="sm"
                  >
                    Nouvelle réservation
                  </ButtonLink>
                )}
              </div>
              {bookings === null ? (
                <p className="text-sm text-ink-muted">Chargement…</p>
              ) : bookings.length === 0 ? (
                <p className="text-sm text-ink-muted">Aucune réservation pour ce client.</p>
              ) : (
                <BookingList
                  bookings={bookings}
                  timeZone={current?.organization.timezone ?? "Europe/Paris"}
                  label="Réservations du client"
                />
              )}
            </section>
          )}

          {canManage && (
            <DangerZone
              archived={archived}
              onToggleArchive={async () => {
                const updated = await api<Customer>(
                  `/customers/${customer.id}/${archived ? "restore" : "archive"}`,
                  {
                    method: "POST",
                  },
                );
                setCustomer(updated);
                setNotice(
                  archived ? "Le client est de nouveau actif." : "Le client a été archivé.",
                );
              }}
              onDelete={async () => {
                const { outcome } = await api<{ outcome: "deleted" | "anonymized" }>(
                  `/customers/${customer.id}`,
                  { method: "DELETE" },
                );
                if (outcome === "deleted") {
                  router.replace("/pro/clients");
                  return;
                }
                await load();
                setNotice(
                  "Données effacées. Le client avait des réservations : elles sont conservées, mais plus rien ne permet de l'identifier.",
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
      <dd className="mt-0.5 break-words text-ink">{value}</dd>
    </div>
  );
}

function DangerZone({
  archived,
  onToggleArchive,
  onDelete,
}: {
  archived: boolean;
  onToggleArchive: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState<"archive" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "archive" | "delete", fn: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card>
      <CardHeader
        title="Archiver ou effacer"
        description="Archiver masque le client de la liste sans rien perdre. Effacer supprime définitivement ses données, par exemple à sa demande (RGPD) ; s'il a des réservations, elles sont conservées et le client est anonymisé."
      />
      <CardBody className="flex flex-wrap items-center gap-3">
        {error && (
          <Alert tone="error" className="w-full">
            {error}
          </Alert>
        )}
        <Button
          variant="secondary"
          loading={busy === "archive"}
          onClick={() => void run("archive", onToggleArchive)}
        >
          {archived ? "Réactiver" : "Archiver"}
        </Button>
        {confirmDelete ? (
          <>
            <Button
              variant="danger"
              loading={busy === "delete"}
              onClick={() => void run("delete", onDelete)}
            >
              Effacer définitivement
            </Button>
            <Button
              variant="ghost"
              onClick={() => setConfirmDelete(false)}
              disabled={busy !== null}
            >
              Annuler
            </Button>
          </>
        ) : (
          <Button variant="danger" onClick={() => setConfirmDelete(true)}>
            Effacer les données
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
