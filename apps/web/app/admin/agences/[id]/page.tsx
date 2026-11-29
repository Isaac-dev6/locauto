"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { ADMIN_TIME_ZONE, type AdminOrganizationDetail } from "@/lib/admin";
import { ApiError, ROLE_LABELS, api, errorMessage } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { organizationTypeLabel } from "@/lib/organization-types";

const when = (iso: string) => formatDateTime(iso, ADMIN_TIME_ZONE);

export default function AdminOrganizationPage() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<AdminOrganizationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDetail(await api<AdminOrganizationDetail>(`/admin/organizations/${id}`));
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
          <TextLink href="/admin">← Retour aux agences</TextLink>
        </p>
      </>
    );
  }
  if (!detail) return <p className="text-sm text-ink-muted">Chargement…</p>;

  const { organization: org, activity } = detail;
  const suspended = org.suspendedAt !== null;

  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-3 text-sm">
        <TextLink href="/admin">← Agences</TextLink>
      </p>
      <PageHeader
        title={org.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            {suspended ? <Badge>Suspendue</Badge> : <Badge tone="brand">Active</Badge>}
            <span>
              {organizationTypeLabel(org.type)} · inscrite le {when(org.createdAt)}
            </span>
          </span>
        }
      />

      {notice && (
        <Alert tone="success" className="mb-6">
          {notice}
        </Alert>
      )}

      <div className="space-y-6">
        <Card>
          <CardHeader
            title="Activité"
            description="Comptages seulement : les fiches clients et le détail des réservations restent privés à l'agence."
          />
          <CardBody>
            <dl className="grid gap-x-6 gap-y-5 text-sm sm:grid-cols-3">
              <Item label="Véhicules en service" value={String(activity.vehicleCount)} />
              <Item label="Clients actifs" value={String(activity.customerCount)} />
              <Item label="Réservations confirmées" value={String(activity.bookingCount)} />
              <Item label="Réservations sur 30 jours" value={String(activity.bookingsLast30Days)} />
              <Item
                label="Dernière réservation"
                value={activity.lastBookingAt ? when(activity.lastBookingAt) : "Aucune"}
              />
              <Item label="Invitations en attente" value={String(detail.pendingInvitationCount)} />
            </dl>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Informations" />
          <CardBody>
            <dl className="grid gap-x-6 gap-y-5 text-sm sm:grid-cols-2">
              <Item label="Raison sociale" value={org.legalName ?? "Non renseignée"} />
              <Item label="SIRET" value={org.siret ?? "Non renseigné"} />
              <Item label="Fuseau horaire" value={org.timezone} />
            </dl>
          </CardBody>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title={`Équipe (${detail.members.length})`} />
          <ul className="divide-y divide-line" aria-label="Membres">
            {detail.members.map((m) => (
              <li
                key={m.userId}
                className="grid gap-x-6 gap-y-0.5 px-5 py-3.5 text-sm sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.6fr)_minmax(0,0.8fr)] sm:items-center sm:px-6"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">
                    {[m.firstName, m.lastName].filter(Boolean).join(" ") || m.email}
                  </span>
                  <span className="block truncate text-ink-muted">{m.email}</span>
                </span>
                <span className="text-ink">{ROLE_LABELS[m.role]}</span>
                <span className="text-ink-muted">depuis le {when(m.joinedAt)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <SuspensionCard
          detail={detail}
          onChange={async (message) => {
            await load();
            setNotice(message);
          }}
        />

        {detail.history.length > 0 && (
          <Card>
            <CardHeader title="Historique des suspensions" />
            <CardBody>
              <ul className="space-y-3 text-sm" aria-label="Historique des suspensions">
                {detail.history.map((h) => (
                  <li key={h.id}>
                    <span className="font-medium text-ink">
                      {h.action === "organization.suspended" ? "Suspendue" : "Réactivée"}
                    </span>{" "}
                    <span className="text-ink-muted">
                      le {when(h.createdAt)}
                      {h.actorEmail ? ` par ${h.actorEmail}` : ""}
                    </span>
                    {h.reason && <span className="block text-ink-muted">Motif : {h.reason}</span>}
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        )}
      </div>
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

function SuspensionCard({
  detail,
  onChange,
}: {
  detail: AdminOrganizationDetail;
  onChange: (message: string) => Promise<void>;
}) {
  const org = detail.organization;
  const suspended = org.suspendedAt !== null;
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();

  async function run() {
    setBusy(true);
    setError(null);
    setFieldError(undefined);
    try {
      if (suspended) {
        await api(`/admin/organizations/${org.id}/reactivate`, { method: "POST" });
        setConfirming(false);
        await onChange("Organisation réactivée : ses membres ont de nouveau accès à l'espace pro.");
      } else {
        await api(`/admin/organizations/${org.id}/suspend`, { body: { reason } });
        setConfirming(false);
        setReason("");
        await onChange("Organisation suspendue : ses membres n'ont plus accès à l'espace pro.");
      }
    } catch (e) {
      const fields = e instanceof ApiError ? e.fieldErrors() : {};
      if (fields.reason) setFieldError(fields.reason);
      else setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={suspended ? "Réactiver l'organisation" : "Suspendre l'organisation"}
        description={
          suspended
            ? `Suspendue le ${when(org.suspendedAt!)}. Motif : ${org.suspensionReason ?? "non précisé"}.`
            : "Ses membres ne pourront plus ouvrir l'espace pro. Rien n'est supprimé : la réactivation rend l'accès tel quel. Le motif reste interne à l'équipe Locauto."
        }
      />
      <CardBody className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {confirming ? (
          <>
            {!suspended && (
              <TextField
                label="Motif de la suspension"
                name="reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                error={fieldError}
                placeholder="ex. Abonnement impayé"
              />
            )}
            <div className="flex flex-wrap gap-3">
              <Button
                variant={suspended ? "primary" : "danger"}
                loading={busy}
                onClick={() => void run()}
              >
                {suspended ? "Confirmer la réactivation" : "Confirmer la suspension"}
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                Annuler
              </Button>
            </div>
          </>
        ) : (
          <Button variant={suspended ? "secondary" : "danger"} onClick={() => setConfirming(true)}>
            {suspended ? "Réactiver" : "Suspendre"}
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
