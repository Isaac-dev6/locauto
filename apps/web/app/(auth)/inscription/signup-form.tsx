"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { api, safeNext } from "@/lib/api";
import { rememberNext } from "@/lib/pending-next";
import { useSubmit } from "@/lib/use-submit";

const MIN_PASSWORD = 10;

export function SignupForm() {
  const params = useSearchParams();
  const rawNext = params.get("next");
  const next = rawNext ? safeNext(rawNext) : null;
  const [values, setValues] = useState({ firstName: "", lastName: "", email: "", password: "" });
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const form = useSubmit();

  const set = (key: keyof typeof values) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!values.firstName.trim()) errors.firstName = "Saisissez votre prénom.";
    if (!values.lastName.trim()) errors.lastName = "Saisissez votre nom.";
    if (!values.email.trim()) errors.email = "Saisissez votre adresse e-mail.";
    if (values.password.length < MIN_PASSWORD) {
      errors.password = `Le mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.`;
    }
    void form.run(async () => {
      await api("/auth/signup", { body: values });
      rememberNext(next);
      setSentTo(values.email.trim().toLowerCase());
    }, errors);
  }

  async function resend() {
    if (!sentTo) return;
    await api("/auth/verify-email/resend", { body: { email: sentTo } }).catch(() => undefined);
    setResent(true);
  }

  if (sentTo) {
    return (
      <AuthShell
        title="Vérifiez votre boîte mail"
        description={
          <>
            Si cette adresse n'est pas déjà utilisée, un lien de confirmation a été envoyé à{" "}
            <strong className="font-medium text-ink">{sentTo}</strong>. Il reste valable 24 heures.
          </>
        }
        footer={
          <>
            Adresse déjà confirmée ? <TextLink href="/connexion">Se connecter</TextLink>
          </>
        }
      >
        <div className="space-y-4">
          {resent && <Alert tone="success">Un nouveau lien vient d'être envoyé.</Alert>}
          <p className="text-sm text-ink-muted">
            Rien reçu après quelques minutes ? Regardez dans les courriers indésirables, ou demandez
            un nouvel envoi.
          </p>
          <Button variant="secondary" onClick={() => void resend()} disabled={resent}>
            Renvoyer le lien
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Créer votre compte"
      description="Quelques informations, puis vous créerez votre agence."
      footer={
        <>
          Déjà un compte ?{" "}
          <TextLink href={next ? `/connexion?next=${encodeURIComponent(next)}` : "/connexion"}>
            Se connecter
          </TextLink>
        </>
      }
    >
      <form onSubmit={onSubmit} onChange={form.clearField} noValidate className="space-y-5">
        {form.message && <Alert tone="error">{form.message}</Alert>}
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Prénom"
            name="firstName"
            autoComplete="given-name"
            value={values.firstName}
            onChange={set("firstName")}
            error={form.fieldErrors.firstName}
            autoFocus
          />
          <TextField
            label="Nom"
            name="lastName"
            autoComplete="family-name"
            value={values.lastName}
            onChange={set("lastName")}
            error={form.fieldErrors.lastName}
          />
        </div>
        <TextField
          label="Adresse e-mail professionnelle"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          value={values.email}
          onChange={set("email")}
          error={form.fieldErrors.email}
        />
        <TextField
          label="Mot de passe"
          type="password"
          name="password"
          autoComplete="new-password"
          value={values.password}
          onChange={set("password")}
          error={form.fieldErrors.password}
          hint={`${MIN_PASSWORD} caractères minimum. Une courte phrase est plus sûre et plus facile à retenir.`}
        />
        <Button type="submit" size="lg" className="w-full" loading={form.pending}>
          Créer mon compte
        </Button>
      </form>
    </AuthShell>
  );
}
