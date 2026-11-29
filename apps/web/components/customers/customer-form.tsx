"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import type { Customer } from "@/lib/customers";
import { useSubmit } from "@/lib/use-submit";

const KEYS = [
  "firstName",
  "lastName",
  "companyName",
  "email",
  "phone",
  "birthDate",
  "addressLine",
  "postalCode",
  "city",
  "country",
  "licenseNumber",
  "licenseIssuedOn",
  "licenseCountry",
  "notes",
] as const;
type Key = (typeof KEYS)[number];
export type CustomerPayload = Record<Key, string | null>;

function initial(c?: Customer): Record<Key, string> {
  const out = {} as Record<Key, string>;
  for (const k of KEYS) out[k] = (c?.[k] as string | null | undefined) ?? "";
  if (!out.country) out.country = "FR";
  return out;
}

/** Formulaire commun à l'ajout et à la modification d'un client. */
export function CustomerForm({
  customer,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  customer?: Customer;
  submitLabel: string;
  onSubmit: (payload: CustomerPayload) => Promise<void>;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState(initial(customer));
  const form = useSubmit();
  const set = (key: Key) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setValues((v) => ({ ...v, [key]: e.target.value }));
  const field = (key: Key) => ({
    name: key,
    value: values[key],
    onChange: set(key),
    error: form.fieldErrors[key],
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!values.firstName.trim()) errors.firstName = "Indiquez le prénom.";
    if (!values.lastName.trim()) errors.lastName = "Indiquez le nom.";
    const payload = {} as CustomerPayload;
    for (const k of KEYS) payload[k] = values[k].trim();
    payload.licenseCountry = payload.licenseCountry || null;
    payload.country = payload.country || "FR";
    void form.run(() => onSubmit(payload), errors);
  }

  return (
    <form onSubmit={submit} onChange={form.clearField} noValidate className="space-y-7">
      {form.message && <Alert tone="error">{form.message}</Alert>}

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Identité</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label="Prénom" autoComplete="off" {...field("firstName")} />
          <TextField label="Nom" autoComplete="off" {...field("lastName")} />
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField label="Date de naissance (facultatif)" type="date" {...field("birthDate")} />
          <TextField
            label="Entreprise (facultatif)"
            hint="Si le client loue pour le compte d'une société."
            {...field("companyName")}
          />
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Coordonnées</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="E-mail (facultatif)"
            type="email"
            inputMode="email"
            autoComplete="off"
            {...field("email")}
          />
          <TextField
            label="Téléphone (facultatif)"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            {...field("phone")}
          />
        </div>
        <TextField label="Adresse (facultatif)" autoComplete="off" {...field("addressLine")} />
        <div className="grid gap-5 sm:grid-cols-[140px_minmax(0,1fr)_120px]">
          <TextField label="Code postal" autoComplete="off" {...field("postalCode")} />
          <TextField label="Ville" autoComplete="off" {...field("city")} />
          <TextField
            label="Pays"
            hint="Code à 2 lettres"
            maxLength={2}
            className="uppercase"
            {...field("country")}
          />
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Permis de conduire</h2>
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_200px_160px]">
          <TextField
            label="Numéro (facultatif)"
            autoComplete="off"
            className="uppercase"
            {...field("licenseNumber")}
          />
          <TextField label="Date d'obtention" type="date" {...field("licenseIssuedOn")} />
          <TextField
            label="Pays de délivrance"
            hint="Ex. FR"
            maxLength={2}
            className="uppercase"
            {...field("licenseCountry")}
          />
        </div>
      </section>

      <div className="space-y-1.5">
        <label htmlFor="customer-notes" className="text-sm font-medium text-ink">
          Notes internes (facultatif)
        </label>
        <textarea
          id="customer-notes"
          name="notes"
          rows={3}
          value={values.notes}
          onChange={set("notes")}
          className="block w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/30"
          placeholder="Visibles uniquement par votre équipe. N'y notez pas de données sensibles (santé, opinions…)."
        />
      </div>

      <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-6">
        {onCancel && (
          <Button variant="secondary" onClick={onCancel} disabled={form.pending}>
            Annuler
          </Button>
        )}
        <Button type="submit" loading={form.pending}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
