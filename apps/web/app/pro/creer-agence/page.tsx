"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { api, type Organization } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ORGANIZATION_TYPES } from "@/lib/organization-types";
import { usePro } from "@/lib/pro-context";
import { useSubmit } from "@/lib/use-submit";

export default function CreateOrganizationPage() {
  const router = useRouter();
  const { current, refresh } = usePro();
  const [type, setType] = useState<Organization["type"]>("agency");
  const [name, setName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [siret, setSiret] = useState("");
  const form = useSubmit();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (name.trim().length < 2)
      errors.name = "Indiquez le nom de votre agence (2 caractères minimum).";
    const cleanSiret = siret.replace(/\s/g, "");
    if (cleanSiret && !/^\d{14}$/.test(cleanSiret)) errors.siret = "Le SIRET contient 14 chiffres.";
    if (legalName.trim() && legalName.trim().length < 2) errors.legalName = "2 caractères minimum.";
    void form.run(async () => {
      await api<Organization>("/organizations", {
        body: {
          type,
          name: name.trim(),
          ...(legalName.trim() ? { legalName: legalName.trim() } : {}),
          ...(cleanSiret ? { siret: cleanSiret } : {}),
        },
      });
      await refresh();
      router.replace("/pro");
    }, errors);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={current ? "Nouvelle organisation" : "Créer votre agence"}
        description="Vous en serez propriétaire. Vous pourrez inviter votre équipe juste après."
      />
      <Card>
        <CardBody className="sm:p-8">
          <form onSubmit={onSubmit} onChange={form.clearField} noValidate className="space-y-7">
            {form.message && <Alert tone="error">{form.message}</Alert>}

            <fieldset>
              <legend className="text-sm font-medium text-ink">Type d'activité</legend>
              <div className="mt-2 grid gap-2">
                {ORGANIZATION_TYPES.map((t) => (
                  <label
                    key={t.value}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-md border px-4 py-3 transition-colors",
                      type === t.value
                        ? "border-brand bg-brand-soft/60"
                        : "border-line-strong hover:bg-surface-muted",
                    )}
                  >
                    <input
                      type="radio"
                      name="type"
                      value={t.value}
                      checked={type === t.value}
                      onChange={() => setType(t.value)}
                      className="mt-1 accent-[var(--brand)]"
                    />
                    <span>
                      <span className="block text-sm font-medium text-ink">{t.label}</span>
                      <span className="block text-sm text-ink-muted">{t.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <TextField
              label="Nom de l'agence"
              name="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              error={form.fieldErrors.name}
              hint="Le nom que verront vos clients."
              autoFocus
            />
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField
                label="Raison sociale (facultatif)"
                name="legalName"
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                error={form.fieldErrors.legalName}
              />
              <TextField
                label="SIRET (facultatif)"
                name="siret"
                inputMode="numeric"
                value={siret}
                onChange={(e) => setSiret(e.target.value)}
                error={form.fieldErrors.siret}
                placeholder="123 456 789 00012"
              />
            </div>

            <div className="flex justify-end border-t border-line pt-6">
              <Button type="submit" size="lg" loading={form.pending}>
                Créer l'agence
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
