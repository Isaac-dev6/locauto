"use client";

import Link from "next/link";
import { Dashboard } from "@/components/dashboard/dashboard";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/api";
import { formatLongDay, todayIn } from "@/lib/dates";
import { organizationTypeLabel } from "@/lib/organization-types";
import { usePro } from "@/lib/pro-context";

/**
 * Accueil « Aujourd'hui » de l'espace pro : les chiffres du jour, les départs et retours dans
 * l'ordre de la journée, et ce qu'il y a à préparer. Tout est calculé à partir des données réelles.
 */
export default function ProHomePage() {
  const { profile, current, can } = usePro();
  if (!current) return null;
  const { organization, role } = current;
  const day = formatLongDay(todayIn(organization.timezone));

  const shortcuts = [
    can("bookings.manage") && { href: "/pro/reservations/nouvelle", label: "Nouvelle réservation" },
    can("bookings.read") && { href: "/pro/planning", label: "Ouvrir le planning" },
    can("fleet.manage") && { href: "/pro/flotte/nouveau", label: "Ajouter un véhicule" },
    can("customers.read") && { href: "/pro/clients", label: "Rechercher un client" },
    can("members.read") && { href: "/pro/equipe", label: "Gérer l'équipe" },
  ].filter((s): s is { href: string; label: string } => Boolean(s));

  const shortcutCard = shortcuts.length > 0 && (
    <Card>
      <CardHeader title="Raccourcis" />
      <ul className="divide-y divide-line" aria-label="Raccourcis">
        {shortcuts.map((s) => (
          <li key={s.href}>
            <Link
              href={s.href}
              className="flex items-center justify-between px-5 py-3 text-sm font-medium text-ink hover:bg-surface-muted/50 sm:px-6"
            >
              {s.label}
              <span aria-hidden className="text-ink-subtle">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );

  const agencyCard = (
    <Card>
      <CardHeader
        title={organization.name}
        description={organizationTypeLabel(organization.type)}
        actions={<Badge tone="brand">{ROLE_LABELS[role]}</Badge>}
      />
      <CardBody>
        <dl className="space-y-3 text-sm">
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
  );
  const aside = (
    <>
      {shortcutCard}
      {agencyCard}
    </>
  );

  return (
    <>
      <PageHeader
        title={`Bonjour${profile.user.firstName ? ` ${profile.user.firstName}` : ""}`}
        description={`${day.charAt(0).toUpperCase()}${day.slice(1)} · ${organization.name}`}
        actions={
          can("bookings.manage") ? (
            <ButtonLink href="/pro/reservations/nouvelle">Nouvelle réservation</ButtonLink>
          ) : undefined
        }
      />

      {can("bookings.read") ? (
        <Dashboard
          timeZone={organization.timezone}
          canSeeStats={can("stats.read")}
          canManageFleet={can("fleet.manage")}
          aside={aside}
        />
      ) : (
        <div className="max-w-md space-y-6">{aside}</div>
      )}
    </>
  );
}

function formatSiret(siret: string): string {
  return siret.replace(/^(\d{3})(\d{3})(\d{3})(\d{5})$/, "$1 $2 $3 $4");
}
