"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { api, safeNext } from "@/lib/api";
import { readPendingNext } from "@/lib/pending-next";
import { useSubmit } from "@/lib/use-submit";

/**
 * La confirmation demande un clic : certains filtres anti-spam ouvrent les liens des e-mails
 * automatiquement, ce qui consommerait le jeton à usage unique sans action de la personne.
 */
export function VerifyEmail() {
  const token = useSearchParams().get("token");
  const [done, setDone] = useState(false);
  const form = useSubmit();

  if (!token) {
    return (
      <AuthShell
        title="Lien incomplet"
        description="Ce lien de confirmation ne contient pas de jeton."
      >
        <ButtonLink href="/connexion" variant="secondary">
          Aller à la connexion
        </ButtonLink>
      </AuthShell>
    );
  }

  if (done) {
    const pending = readPendingNext();
    const href = pending
      ? `/connexion?next=${encodeURIComponent(safeNext(pending))}`
      : "/connexion";
    return (
      <AuthShell
        title="Adresse confirmée"
        description="Votre compte est actif. Connectez-vous pour continuer."
      >
        <ButtonLink href={href} size="lg" className="w-full">
          Se connecter
        </ButtonLink>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Confirmer votre adresse"
      description="Un dernier clic pour activer votre compte Locauto."
    >
      <div className="space-y-5">
        {form.message && (
          <Alert tone="error">
            {form.message} Connectez-vous avec votre adresse pour recevoir un nouveau lien.
          </Alert>
        )}
        <Button
          size="lg"
          className="w-full"
          loading={form.pending}
          onClick={() =>
            void form.run(async () => {
              await api("/auth/verify-email", { body: { token } });
              setDone(true);
            })
          }
        >
          Confirmer mon adresse
        </Button>
      </div>
    </AuthShell>
  );
}
