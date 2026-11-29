"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/layout/auth-shell";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { TextLink } from "@/components/ui/text-link";
import { api, errorMessage, safeNext } from "@/lib/api";
import { clearPendingNext } from "@/lib/pending-next";
import { useSubmit } from "@/lib/use-submit";

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const nextQuery = params.get("next") ? `?next=${encodeURIComponent(next)}` : "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resend, setResend] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const form = useSubmit();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    setResend("idle");
    const errors: Record<string, string> = {};
    if (!email.trim()) errors.email = "Saisissez votre adresse e-mail.";
    if (!password) errors.password = "Saisissez votre mot de passe.";
    void form.run(async () => {
      await api("/auth/login", { body: { email, password } });
      clearPendingNext();
      router.replace(next);
    }, errors);
  }

  async function resendVerification() {
    setResend("sending");
    try {
      await api("/auth/verify-email/resend", { body: { email } });
      setResend("sent");
    } catch (e) {
      console.error(errorMessage(e));
      setResend("error");
    }
  }

  const notVerified = form.error?.code === "EMAIL_NOT_VERIFIED";

  return (
    <AuthShell
      title="Connexion"
      description="Accédez à l'espace de votre agence."
      footer={
        <>
          Pas encore de compte ?{" "}
          <TextLink href={`/inscription${nextQuery}`}>Créer un compte</TextLink>
        </>
      }
    >
      <form onSubmit={onSubmit} onChange={form.clearField} noValidate className="space-y-5">
        {form.message && !notVerified && <Alert tone="error">{form.message}</Alert>}
        {notVerified && (
          <Alert tone={resend === "sent" ? "success" : "error"}>
            {resend === "sent" ? (
              "Un nouveau lien de confirmation vient de vous être envoyé, s'il reste valide pour ce compte."
            ) : (
              <>
                {form.message}{" "}
                <button
                  type="button"
                  className="font-medium underline underline-offset-4"
                  onClick={() => void resendVerification()}
                  disabled={resend === "sending"}
                >
                  {resend === "sending" ? "Envoi…" : "Renvoyer le lien"}
                </button>
                {resend === "error" && " L'envoi a échoué, réessayez."}
              </>
            )}
          </Alert>
        )}
        <TextField
          label="Adresse e-mail"
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={form.fieldErrors.email}
          autoFocus
        />
        <TextField
          label="Mot de passe"
          type="password"
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={form.fieldErrors.password}
          trailing={
            <TextLink href="/mot-de-passe-oublie">
              <span className="text-sm">Mot de passe oublié ?</span>
            </TextLink>
          }
        />
        <Button type="submit" size="lg" className="w-full" loading={form.pending}>
          Se connecter
        </Button>
      </form>
    </AuthShell>
  );
}
