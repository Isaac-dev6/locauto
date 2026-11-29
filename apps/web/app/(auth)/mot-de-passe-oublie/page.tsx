"use client";

import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { api } from "@/lib/api";
import { useSubmit } from "@/lib/use-submit";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const form = useSubmit();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void form.run(
      async () => {
        await api("/auth/password/forgot", { body: { email } });
        setSent(true);
      },
      email.trim() ? {} : { email: "Saisissez votre adresse e-mail." },
    );
  }

  return (
    <AuthShell
      title="Mot de passe oublié"
      description="Indiquez votre adresse : nous vous enverrons un lien pour choisir un nouveau mot de passe."
      footer={<TextLink href="/connexion">Retour à la connexion</TextLink>}
    >
      {sent ? (
        <Alert tone="success">
          Si un compte existe pour cette adresse, un e-mail vient d'être envoyé. Le lien est valable
          une heure.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} onChange={form.clearField} noValidate className="space-y-5">
          {form.message && <Alert tone="error">{form.message}</Alert>}
          <TextField
            label="Adresse e-mail"
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={form.fieldErrors.email}
            autoFocus
          />
          <Button type="submit" size="lg" className="w-full" loading={form.pending}>
            Envoyer le lien
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
