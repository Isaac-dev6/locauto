"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/field";
import {
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  api,
  errorMessage,
  type Invitation,
  type Member,
  type Role,
} from "@/lib/api";
import { usePro } from "@/lib/pro-context";
import { useSubmit } from "@/lib/use-submit";

const ROLES: Role[] = ["owner", "manager", "agent", "accountant"];
const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export default function TeamPage() {
  const { profile, can } = usePro();
  const canManage = can("members.manage");
  const [members, setMembers] = useState<Member[] | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const [m, i] = await Promise.all([
        api<Member[]>("/organizations/current/members"),
        canManage ? api<Invitation[]>("/organizations/current/invitations") : Promise.resolve([]),
      ]);
      setMembers(m);
      setInvitations(i);
      setLoadError(null);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, [canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: () => Promise<unknown>, success: string) {
    setNotice(null);
    try {
      await action();
      setNotice({ tone: "success", text: success });
      await load();
    } catch (e) {
      setNotice({ tone: "error", text: errorMessage(e) });
    }
  }

  if (!can("members.read")) {
    return <Alert tone="error">Votre rôle ne permet pas de consulter l'équipe.</Alert>;
  }

  return (
    <>
      <PageHeader
        title="Équipe"
        description="Les personnes qui ont accès à cette organisation, et ce qu'elles peuvent y faire."
      />

      {loadError && (
        <Alert tone="error" className="mb-6">
          {loadError}
        </Alert>
      )}
      {notice && (
        <Alert tone={notice.tone} className="mb-6">
          {notice.text}
        </Alert>
      )}

      <div className="space-y-6">
        {canManage && (
          <InviteCard
            onInvited={(email) => act(async () => undefined, `Invitation envoyée à ${email}.`)}
          />
        )}

        <Card>
          <CardHeader
            title="Membres"
            description={
              members ? `${members.length} personne${members.length > 1 ? "s" : ""}` : undefined
            }
          />
          {members === null && !loadError ? (
            <CardBody className="text-sm text-ink-muted">Chargement…</CardBody>
          ) : (
            <ul className="divide-y divide-line" aria-label="Membres">
              {(members ?? []).map((member) => (
                <MemberRow
                  key={member.userId}
                  member={member}
                  isSelf={member.userId === profile.user.id}
                  canManage={canManage}
                  onChangeRole={(role) =>
                    act(
                      () =>
                        api(`/organizations/current/members/${member.userId}`, {
                          method: "PATCH",
                          body: { role },
                        }),
                      `${displayName(member)} est maintenant ${ROLE_LABELS[role].toLowerCase()}.`,
                    )
                  }
                  onRemove={() =>
                    act(
                      () =>
                        api(`/organizations/current/members/${member.userId}`, {
                          method: "DELETE",
                        }),
                      `${displayName(member)} n'a plus accès à l'organisation.`,
                    )
                  }
                />
              ))}
            </ul>
          )}
        </Card>

        {canManage && invitations.length > 0 && (
          <Card>
            <CardHeader
              title="Invitations en attente"
              description="Chaque lien reste valable 7 jours."
            />
            <ul className="divide-y divide-line" aria-label="Invitations en attente">
              {invitations.map((inv) => (
                <li
                  key={inv.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5 sm:px-6"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{inv.email}</p>
                    <p className="text-sm text-ink-muted">
                      Expire le {dateFormat.format(new Date(inv.expiresAt))}
                    </p>
                  </div>
                  <Badge>{ROLE_LABELS[inv.role]}</Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void act(
                        () =>
                          api(`/organizations/current/invitations/${inv.id}`, { method: "DELETE" }),
                        `L'invitation de ${inv.email} est annulée.`,
                      )
                    }
                  >
                    Annuler
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card>
          <CardHeader title="Les rôles" />
          <CardBody>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              {ROLES.map((r) => (
                <div key={r}>
                  <dt className="font-medium text-ink">{ROLE_LABELS[r]}</dt>
                  <dd className="mt-0.5 text-ink-muted">{ROLE_DESCRIPTIONS[r]}</dd>
                </div>
              ))}
            </dl>
          </CardBody>
        </Card>
      </div>
    </>
  );
}

function InviteCard({ onInvited }: { onInvited: (email: string) => Promise<void> }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("agent");
  const form = useSubmit();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.run(
      async () => {
        const sentTo = email.trim().toLowerCase();
        await api("/organizations/current/invitations", { body: { email: sentTo, role } });
        setEmail("");
        await onInvited(sentTo);
      },
      email.trim() ? {} : { email: "Saisissez l'adresse e-mail de la personne à inviter." },
    );
  }

  return (
    <Card>
      <CardHeader
        title="Inviter un collaborateur"
        description="La personne reçoit un e-mail et rejoint l'organisation avec ce rôle."
      />
      <CardBody>
        <form
          onSubmit={onSubmit}
          noValidate
          className="grid items-start gap-4 sm:grid-cols-[minmax(0,1fr)_200px_auto]"
        >
          <TextField
            label="Adresse e-mail"
            type="email"
            name="inviteEmail"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={form.fieldErrors.email ?? form.message ?? undefined}
          />
          <SelectField
            label="Rôle"
            name="inviteRole"
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            options={ROLE_OPTIONS}
          />
          <Button type="submit" className="sm:mt-[26px]" loading={form.pending}>
            Envoyer l'invitation
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

function MemberRow({
  member,
  isSelf,
  canManage,
  onChangeRole,
  onRemove,
}: {
  member: Member;
  isSelf: boolean;
  canManage: boolean;
  onChangeRole: (role: Role) => Promise<void>;
  onRemove: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const editable = canManage && !isSelf;

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5 sm:px-6">
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-ink-muted"
        aria-hidden="true"
      >
        {initials(member)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink">
          {displayName(member)}
          {isSelf && <span className="ml-2 font-normal text-ink-subtle">(vous)</span>}
        </p>
        <p className="truncate text-sm text-ink-muted">{member.email}</p>
      </div>
      {editable ? (
        <>
          <select
            aria-label={`Rôle de ${displayName(member)}`}
            className="h-8 rounded-md border border-line-strong bg-surface px-2 text-sm text-ink"
            value={member.role}
            disabled={busy}
            onChange={(e) => void run(() => onChangeRole(e.target.value as Role))}
          >
            {ROLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {confirming ? (
            <span className="flex items-center gap-1">
              <Button variant="danger" size="sm" loading={busy} onClick={() => void run(onRemove)}>
                Confirmer le retrait
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setConfirming(false)}
                disabled={busy}
              >
                Garder
              </Button>
            </span>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Retirer
            </Button>
          )}
        </>
      ) : (
        <Badge tone={member.role === "owner" ? "brand" : "neutral"}>
          {ROLE_LABELS[member.role]}
        </Badge>
      )}
    </li>
  );
}

function displayName(m: Member): string {
  const full = [m.firstName, m.lastName].filter(Boolean).join(" ");
  return full || m.email;
}

function initials(m: Member): string {
  const value = `${m.firstName?.[0] ?? ""}${m.lastName?.[0] ?? ""}`.toUpperCase();
  return value || m.email[0]!.toUpperCase();
}
