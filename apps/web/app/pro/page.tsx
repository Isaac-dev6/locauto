"use client";

import { useEffect, useState } from "react";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ROLE_LABELS, api } from "@/lib/api";
import { organizationTypeLabel } from "@/lib/organization-types";
import { usePro } from "@/lib/pro-context";
import type { Booking } from "@/lib/bookings";
import type { Vehicle } from "@/lib/vehicles";

/**
 * Accueil de l'espace pro. Volontairement sobre : seules les actions qui fonctionnent vraiment
 * sont cliquables ; les modules à venir sont listés comme tels, sans faux chiffres.
 */
const UPCOMING = [
  { title: "Tableau de bord", text: "Taux d'occupation, chiffre d'affaires et départs du jour." },
];

export default function ProHomePage() {
  const { profile, current, can } = usePro();
  const [fleetCount, setFleetCount] = useState<number | null>(null);
  const canReadFleet = can("fleet.read");
  const canReadBookings = can("bookings.read");
  const [upcomingCount, setUpcomingCount] = useState<number | null>(null);

  useEffect(() => {
    if (!canReadBookings) return;
    api<Booking[]>("/bookings?scope=upcoming")
      .then((list) => setUpcomingCount(list.length))
      .catch(() => setUpcomingCount(null));
  }, [canReadBookings]);

  useEffect(() => {
    if (!canReadFleet) return;
    api<Vehicle[]>("/fleet/vehicles")
      .then((list) => setFleetCount(list.length))
      .catch(() => setFleetCount(null));
  }, [canReadFleet]);

  if (!current) return null;
  const { organization, role } = current;

  return (
    <>
      <PageHeader
        title={`Bonjour${profile.user.firstName ? ` ${profile.user.firstName}` : ""}`}
        description="Voici l'état de votre espace Locauto."
      />

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="md:col-span-2">
          <CardHeader
            title={organization.name}
            description={organizationTypeLabel(organization.type)}
            actions={<Badge tone="brand">{ROLE_LABELS[role]}</Badge>}
          />
          <CardBody>
            <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-subtle">Raison sociale</dt>
                <dd className="mt-0.5 text-ink">{organization.legalName ?? "Non renseignée"}</dd>
              </div>
              <div>
                <dt className="text-ink-subtle">SIRET</dt>
                <dd className="mt-0.5 text-ink tabular-nums">
                  {organization.siret ? formatSiret(organization.siret) : "Non renseigné"}
                </dd>
              </div>
            </dl>
          </CardBody>
        </Card>

        {canReadBookings && (
          <Card>
            <CardHeader
              title="Réservations"
              description={
                upcomingCount === null
                  ? "Vos locations à venir et en cours."
                  : upcomingCount === 0
                    ? "Aucune réservation à venir."
                    : `${upcomingCount} réservation${upcomingCount > 1 ? "s" : ""} à venir ou en cours.`
              }
            />
            <CardBody className="flex flex-wrap gap-3">
              {can("bookings.manage") && (
                <ButtonLink href="/pro/reservations/nouvelle">Nouvelle réservation</ButtonLink>
              )}
              <ButtonLink href="/pro/reservations" variant="secondary">
                Voir les réservations
              </ButtonLink>
              <ButtonLink href="/pro/planning" variant="secondary">
                Planning
              </ButtonLink>
            </CardBody>
          </Card>
        )}

        {canReadFleet && (
          <Card>
            <CardHeader
              title="Flotte"
              description={
                fleetCount === null
                  ? "Vos véhicules et leurs caractéristiques."
                  : fleetCount === 0
                    ? "Aucun véhicule pour l'instant."
                    : `${fleetCount} véhicule${fleetCount > 1 ? "s" : ""} en service.`
              }
            />
            <CardBody>
              <ButtonLink href="/pro/flotte" variant="secondary">
                Voir la flotte
              </ButtonLink>
            </CardBody>
          </Card>
        )}

        {can("members.read") && (
          <Card>
            <CardHeader
              title="Votre équipe"
              description="Invitez vos collaborateurs et choisissez leurs droits."
            />
            <CardBody>
              <ButtonLink href="/pro/equipe" variant="secondary">
                Gérer l'équipe
              </ButtonLink>
            </CardBody>
          </Card>
        )}
      </div>

      <section className="mt-10" aria-labelledby="upcoming">
        <h2 id="upcoming" className="text-sm font-medium text-ink-muted">
          En préparation
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {UPCOMING.map((m) => (
            <li
              key={m.title}
              className="rounded-lg border border-dashed border-line-strong px-5 py-4"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium text-ink">{m.title}</span>
                <Badge>Bientôt</Badge>
              </div>
              <p className="mt-1 text-sm text-ink-muted">{m.text}</p>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function formatSiret(siret: string): string {
  return siret.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4");
}
