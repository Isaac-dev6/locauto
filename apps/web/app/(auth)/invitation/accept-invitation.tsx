"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { api, type Profile } from "@/lib/api";
import { useSubmit } from "@/lib/use-submit";

type Viewer =
  { status: "loading" } | { status: "anonymous" } | { status: "signed-in"; profile: Profile };

export function AcceptInvitation() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [viewer, setViewer] = useState<Viewer>({ status: "loading" });
  const form = useSubmit();

  useEffect(() => {
    api<Profile>("/auth/me")
      .then((profile) => setViewer({ status: "signed-in", profile }))
      // 401 attendu si personne n'est connecté ; toute autre erreur mène au même choix.
      .catch(() => setViewer({ status: "anonymous" }));
  }, []);

  if (!token) {
    return (
      <AuthShell
        title="Lien incomplet"
        description="Ce lien d'invitation ne contient pas de jeton."
      >
        <ButtonLink href="/connexion" variant="secondary">
          Aller à la connexion
        </ButtonLink>
      </AuthShell>
    );
  }

  const here = `/invitation?token=${encodeURIComponent(token)}`;

  if (viewer.status === "loading") {
    return <AuthShell title="Invitation">{null}</AuthShell>;
  }

  if (viewer.status === "anonymous") {
    return (
      <AuthShell
        title="Rejoindre une équipe"
        description="Vous avez été invité·e à rejoindre une organisation sur Locauto. Connectez-vous ou créez votre compte avec l'adresse qui a reçu l'invitation."
      >
        <div className="space-y-3">
          <ButtonLink
            href={`/connexion?next=${encodeURIComponent(here)}`}
            size="lg"
            className="w-full"
          >
            J'ai déjà un compte
          </ButtonLink>
          <ButtonLink
            href={`/inscription?next=${encodeURIComponent(here)}`}
            variant="secondary"
            size="lg"
            className="w-full"
          >
            Créer mon compte
          </ButtonLink>
        </div>
      </AuthShell>
    );
  }

  const mismatch = form.error?.code === "INVITATION_EMAIL_MISMATCH";

  return (
    <AuthShell
      title="Rejoindre une équipe"
      description={
        <>
          Vous êtes connecté·e en tant que{" "}
          <strong className="font-medium text-ink">{viewer.profile.user.email}</strong>.
        </>
      }
    >
      <div className="space-y-4">
        {form.message && <Alert tone="error">{form.message}</Alert>}
        <Button
          size="lg"
          className="w-full"
          loading={form.pending}
          onClick={() =>
            void form.run(async () => {
              await api("/invitations/accept", { body: { token } });
              router.replace("/pro");
            })
          }
        >
          Accepter l'invitation
        </Button>
        {mismatch && (
          <Button
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={async () => {
              await api("/auth/logout", { method: "POST" }).catch(() => undefined);
              router.replace(`/connexion?next=${encodeURIComponent(here)}`);
            }}
          >
            Changer de compte
          </Button>
        )}
      </div>
    </AuthShell>
  );
}
