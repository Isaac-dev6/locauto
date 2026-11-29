"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { Button, ButtonLink } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { api } from "@/lib/api";
import { useSubmit } from "@/lib/use-submit";

export function ResetPasswordForm() {
  const token = useSearchParams().get("token");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [done, setDone] = useState(false);
  const form = useSubmit();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (password.length < 10) errors.password = "Au moins 10 caractères.";
    else if (password !== confirm) errors.confirm = "Les deux mots de passe ne correspondent pas.";
    void form.run(async () => {
      await api("/auth/password/reset", { body: { token, password } });
      setDone(true);
    }, errors);
  }

  if (done) {
    return (
      <AuthShell
        title="Mot de passe modifié"
        description="Par sécurité, toutes vos sessions ont été fermées. Connectez-vous avec votre nouveau mot de passe."
      >
        <ButtonLink href="/connexion" size="lg" className="w-full">
          Se connecter
        </ButtonLink>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Choisir un nouveau mot de passe"
      footer={<TextLink href="/mot-de-passe-oublie">Demander un nouveau lien</TextLink>}
    >
      {!token ? (
        <Alert tone="error">Ce lien ne contient pas de jeton. Demandez un nouveau lien.</Alert>
      ) : (
        <form onSubmit={onSubmit} onChange={form.clearField} noValidate className="space-y-5">
          {form.message && <Alert tone="error">{form.message}</Alert>}
          <TextField
            label="Nouveau mot de passe"
            name="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={form.fieldErrors.password}
            hint="10 caractères minimum."
            autoFocus
          />
          <TextField
            label="Confirmer le mot de passe"
            name="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            error={form.fieldErrors.confirm}
          />
          <Button type="submit" size="lg" className="w-full" loading={form.pending}>
            Enregistrer
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
