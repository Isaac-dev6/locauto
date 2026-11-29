"use client";

import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/api";
import { organizationTypeLabel } from "@/lib/organization-types";
import { usePro } from "@/lib/pro-context";

/**
 * Accueil de l'espace pro. Volontairement sobre : seules les actions qui fonctionnent vraiment
 * sont cliquables ; les modules à venir sont listés comme tels, sans faux chiffres.
 */
const UPCOMING = [
  { title: "Flotte", text: "Vos véhicules, leurs documents et leur état." },
  { title: "Clients", text: "Fiches clients, permis et historique de location." },
  {
    title: "Réservations",
    text: "Réservations au comptoir et par téléphone, sans double location.",
  },
  { title: "Planning", text: "La disponibilité de chaque véhicule, jour par jour." },
];

export default function ProHomePage() {
  const { profile, current, can } = usePro();
  if (!current) return null;
  const { organization, role } = current;

  return (
    <>
      <PageHeader
        title={`Bonjour${profile.user.firstName ? ` ${profile.user.firstName}` : ""}`}
        description="Voici l'état de votre espace Locauto."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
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
