"use client";

import { useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { useSubmit } from "@/lib/use-submit";
import {
  CATEGORY_LABELS,
  FUEL_LABELS,
  TRANSMISSION_LABELS,
  options,
  formatRegistration,
  type Vehicle,
} from "@/lib/vehicles";

export interface VehiclePayload {
  registration: string;
  make: string;
  model: string;
  category: Vehicle["category"];
  fuel: Vehicle["fuel"];
  transmission: Vehicle["transmission"];
  seats: number;
  year: number | null;
  color: string;
  vin: string;
  mileageKm: number | null;
  notes: string;
}

function initial(v?: Vehicle) {
  return {
    registration: v ? formatRegistration(v.registration) : "",
    make: v?.make ?? "",
    model: v?.model ?? "",
    category: v?.category ?? "compact",
    fuel: v?.fuel ?? "petrol",
    transmission: v?.transmission ?? "manual",
    seats: String(v?.seats ?? 5),
    year: v?.year ? String(v.year) : "",
    color: v?.color ?? "",
    vin: v?.vin ?? "",
    mileageKm: v?.mileageKm !== null && v?.mileageKm !== undefined ? String(v.mileageKm) : "",
    notes: v?.notes ?? "",
  };
}

const toInt = (value: string): number | null => {
  const clean = value.replace(/[\s\u202f.]/g, "");
  return clean === "" ? null : Number(clean);
};

/** Formulaire commun à l'ajout et à la modification d'un véhicule. */
export function VehicleForm({
  vehicle,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  vehicle?: Vehicle;
  submitLabel: string;
  onSubmit: (payload: VehiclePayload) => Promise<void>;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState(initial(vehicle));
  const form = useSubmit();
  const set =
    (key: keyof typeof values) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: e.target.value }));

  function submit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!values.registration.trim()) errors.registration = "Indiquez l'immatriculation.";
    if (!values.make.trim()) errors.make = "Indiquez la marque.";
    if (!values.model.trim()) errors.model = "Indiquez le modèle.";
    const year = toInt(values.year);
    if (year !== null && !Number.isInteger(year)) errors.year = "Année invalide.";
    const mileageKm = toInt(values.mileageKm);
    if (mileageKm !== null && (!Number.isInteger(mileageKm) || mileageKm < 0)) {
      errors.mileageKm = "Kilométrage invalide.";
    }
    void form.run(
      () =>
        onSubmit({
          registration: values.registration,
          make: values.make,
          model: values.model,
          category: values.category as Vehicle["category"],
          fuel: values.fuel as Vehicle["fuel"],
          transmission: values.transmission as Vehicle["transmission"],
          seats: Number(values.seats),
          year,
          color: values.color,
          vin: values.vin,
          mileageKm,
          notes: values.notes,
        }),
      errors,
    );
  }

  return (
    <form onSubmit={submit} onChange={form.clearField} noValidate className="space-y-7">
      {form.message && <Alert tone="error">{form.message}</Alert>}

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Identification</h2>
        <div className="grid gap-5 sm:grid-cols-3">
          <TextField
            label="Immatriculation"
            name="registration"
            value={values.registration}
            onChange={set("registration")}
            error={form.fieldErrors.registration}
            placeholder="AB-123-CD"
            autoCapitalize="characters"
            autoComplete="off"
            className="uppercase"
          />
          <TextField
            label="Marque"
            name="make"
            value={values.make}
            onChange={set("make")}
            error={form.fieldErrors.make}
            placeholder="Renault"
          />
          <TextField
            label="Modèle"
            name="model"
            value={values.model}
            onChange={set("model")}
            error={form.fieldErrors.model}
            placeholder="Clio"
          />
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Caractéristiques</h2>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <SelectField
            label="Catégorie"
            name="category"
            value={values.category}
            onChange={set("category")}
            options={options(CATEGORY_LABELS)}
          />
          <SelectField
            label="Énergie"
            name="fuel"
            value={values.fuel}
            onChange={set("fuel")}
            options={options(FUEL_LABELS)}
          />
          <SelectField
            label="Boîte de vitesses"
            name="transmission"
            value={values.transmission}
            onChange={set("transmission")}
            options={options(TRANSMISSION_LABELS)}
          />
          <SelectField
            label="Places"
            name="seats"
            value={values.seats}
            onChange={set("seats")}
            error={form.fieldErrors.seats}
            options={Array.from({ length: 9 }, (_, i) => ({
              value: String(i + 1),
              label: String(i + 1),
            }))}
          />
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          <TextField
            label="Année (facultatif)"
            name="year"
            inputMode="numeric"
            value={values.year}
            onChange={set("year")}
            error={form.fieldErrors.year}
            placeholder="2024"
          />
          <TextField
            label="Couleur (facultatif)"
            name="color"
            value={values.color}
            onChange={set("color")}
            error={form.fieldErrors.color}
          />
          <TextField
            label="Kilométrage (facultatif)"
            name="mileageKm"
            inputMode="numeric"
            value={values.mileageKm}
            onChange={set("mileageKm")}
            error={form.fieldErrors.mileageKm}
            hint="En kilomètres, au compteur."
          />
        </div>
        <TextField
          label="Numéro VIN (facultatif)"
          name="vin"
          value={values.vin}
          onChange={set("vin")}
          error={form.fieldErrors.vin}
          hint="17 caractères, case E de la carte grise."
          autoCapitalize="characters"
          autoComplete="off"
          className="uppercase"
        />
      </section>

      <div className="space-y-1.5">
        <label htmlFor="vehicle-notes" className="text-sm font-medium text-ink">
          Notes internes (facultatif)
        </label>
        <textarea
          id="vehicle-notes"
          name="notes"
          rows={3}
          value={values.notes}
          onChange={set("notes")}
          className="block w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/30"
          placeholder="Visibles uniquement par votre équipe."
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
