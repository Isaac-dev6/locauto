"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SelectField, TextField } from "@/components/ui/field";
import { api } from "@/lib/api";
import {
  HANDOVER_DESCRIPTIONS,
  HANDOVER_LABELS,
  enabledModes,
  type AvailableVehicle,
  type Booking,
  type BookingSettings,
  type HandoverMode,
} from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { customerName, type Customer } from "@/lib/customers";
import { formatDuration, isoToZoned, zonedToIso } from "@/lib/dates";
import { centsToInput, formatCents, parseEuros } from "@/lib/money";
import { useSubmit } from "@/lib/use-submit";
import { formatRegistration } from "@/lib/vehicles";

export interface BookingPayload {
  vehicleId: string;
  customerId: string;
  startsAt: string;
  endsAt: string;
  handoverMode: HandoverMode;
  deliveryAddress: string | null;
  rentalPriceCents: number;
  deliveryFeeCents?: number;
  notes: string | null;
}

type CustomerOption = Pick<Customer, "id" | "firstName" | "lastName" | "companyName" | "email">;

const textareaClass =
  "block w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/30";

/** Demain (ou dans `days` jours) à 9 h, heure de l'agence. */
function defaultLocal(days: number, timeZone: string): string {
  const today = isoToZoned(new Date().toISOString(), timeZone).slice(0, 10);
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return `${d.toISOString().slice(0, 10)}T09:00`;
}

function nextDay(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

function customerLabel(c: CustomerOption): string {
  return [customerName(c), c.companyName, c.email].filter(Boolean).join(" · ");
}

/** Formulaire commun à la création et à la modification d'une réservation. */
export function BookingForm({
  booking,
  settings,
  timeZone,
  initialCustomerId,
  initialVehicleId,
  initialDay,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  booking?: Booking;
  settings: BookingSettings;
  timeZone: string;
  initialCustomerId?: string;
  /** Depuis le planning : véhicule et jour de départ cliqués. */
  initialVehicleId?: string;
  initialDay?: string;
  submitLabel: string;
  onSubmit: (payload: BookingPayload) => Promise<void>;
  onCancel?: () => void;
}) {
  const form = useSubmit();
  const modes = useMemo(() => {
    const list = enabledModes(settings);
    // Une réservation existante garde son mode, même si l'agence ne le propose plus.
    if (booking && !list.includes(booking.handoverMode)) list.push(booking.handoverMode);
    return list;
  }, [settings, booking]);

  const validDay = initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay) ? initialDay : null;
  const [start, setStart] = useState(
    booking
      ? isoToZoned(booking.startsAt, timeZone)
      : validDay
        ? `${validDay}T09:00`
        : defaultLocal(1, timeZone),
  );
  const [end, setEnd] = useState(
    booking
      ? isoToZoned(booking.endsAt, timeZone)
      : validDay
        ? `${nextDay(validDay)}T09:00`
        : defaultLocal(2, timeZone),
  );
  const [vehicleId, setVehicleId] = useState(booking?.vehicleId ?? initialVehicleId ?? "");
  const [vehicles, setVehicles] = useState<AvailableVehicle[] | null>(null);
  const [vehiclesError, setVehiclesError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState(booking?.customerId ?? initialCustomerId ?? "");
  const [customerQuery, setCustomerQuery] = useState("");
  const [customers, setCustomers] = useState<CustomerOption[]>(booking ? [booking.customer] : []);

  const [mode, setMode] = useState<HandoverMode>(booking?.handoverMode ?? modes[0] ?? "agency");
  const [address, setAddress] = useState(booking?.deliveryAddress ?? "");
  const [fee, setFee] = useState(
    centsToInput(
      booking?.handoverMode === "delivery" ? booking.deliveryFeeCents : settings.deliveryFeeCents,
    ),
  );
  const [price, setPrice] = useState(booking ? centsToInput(booking.rentalPriceCents) : "");
  const [notes, setNotes] = useState(booking?.notes ?? "");

  const startsAt = zonedToIso(start, timeZone);
  const endsAt = zonedToIso(end, timeZone);
  const periodValid = startsAt !== null && endsAt !== null && endsAt > startsAt;

  // Véhicules libres sur la période choisie.
  useEffect(() => {
    if (!periodValid) {
      setVehicles(null);
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ startsAt: startsAt!, endsAt: endsAt! });
    if (booking) params.set("excludeBookingId", booking.id);
    api<AvailableVehicle[]>(`/bookings/available-vehicles?${params.toString()}`)
      .then((list) => {
        if (cancelled) return;
        setVehicles(list);
        setVehiclesError(null);
        setVehicleId((current) =>
          list.some((v) => v.id === current) ? current : (list[0]?.id ?? ""),
        );
      })
      .catch((e: unknown) => {
        if (!cancelled) setVehiclesError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [periodValid, startsAt, endsAt, booking]);

  // Client présélectionné (depuis sa fiche).
  useEffect(() => {
    if (!initialCustomerId || booking) return;
    api<Customer>(`/customers/${initialCustomerId}`)
      .then((c) => setCustomers((list) => (list.some((x) => x.id === c.id) ? list : [c, ...list])))
      .catch(() => undefined);
  }, [initialCustomerId, booking]);

  // Recherche de clients (actifs), avec une courte attente entre deux frappes.
  useEffect(() => {
    const q = customerQuery.trim();
    if (!q) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      api<CustomerOption[]>(`/customers?${new URLSearchParams({ q, status: "active" }).toString()}`)
        .then((list) => {
          if (cancelled) return;
          setCustomers((previous) => {
            const selected = previous.find((c) => c.id === customerId);
            const merged =
              selected && !list.some((c) => c.id === selected.id) ? [selected, ...list] : list;
            return merged;
          });
          setCustomerId((current) =>
            current &&
            (list.some((c) => c.id === current) || customers.some((c) => c.id === current))
              ? current
              : (list[0]?.id ?? ""),
          );
        })
        .catch(() => undefined);
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerQuery]);

  const priceCents = parseEuros(price);
  const feeCents = mode === "delivery" ? parseEuros(fee) : 0;
  const total = priceCents !== null && feeCents !== null ? priceCents + feeCents : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string> = {};
    if (!startsAt) errors.startsAt = "Indiquez la date et l'heure de départ.";
    if (!endsAt) errors.endsAt = "Indiquez la date et l'heure de retour.";
    else if (startsAt && endsAt <= startsAt) errors.endsAt = "Le retour doit être après le départ.";
    if (!vehicleId) errors.vehicleId = "Choisissez un véhicule libre sur cette période.";
    if (!customerId) errors.customerId = "Recherchez et choisissez le client.";
    if (priceCents === null)
      errors.rentalPriceCents = "Indiquez le prix en euros (ex. 180 ou 180,50).";
    if (mode === "delivery") {
      if (!address.trim()) errors.deliveryAddress = "Indiquez l'adresse de livraison.";
      if (feeCents === null)
        errors.deliveryFeeCents = "Indiquez les frais en euros (0 si offerts).";
    }
    void form.run(
      () =>
        onSubmit({
          vehicleId,
          customerId,
          startsAt: startsAt!,
          endsAt: endsAt!,
          handoverMode: mode,
          deliveryAddress: mode === "delivery" ? address.trim() : null,
          rentalPriceCents: priceCents!,
          ...(mode === "delivery" ? { deliveryFeeCents: feeCents! } : {}),
          notes: notes.trim() || null,
        }),
      errors,
    );
  }

  const vehicleOptions = (vehicles ?? []).map((v) => ({
    value: v.id,
    label: `${v.make} ${v.model} · ${formatRegistration(v.registration)}`,
  }));

  return (
    <form onSubmit={submit} onChange={form.clearField} noValidate className="space-y-7">
      {form.message && <Alert tone="error">{form.message}</Alert>}

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Période</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Départ"
            type="datetime-local"
            name="startsAt"
            value={start}
            onChange={(e) => setStart(e.target.value)}
            error={form.fieldErrors.startsAt}
          />
          <TextField
            label="Retour"
            type="datetime-local"
            name="endsAt"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
            error={form.fieldErrors.endsAt}
            hint={periodValid ? `Durée : ${formatDuration(startsAt!, endsAt!)}` : undefined}
          />
        </div>
      </section>

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Véhicule</h2>
        {!periodValid ? (
          <p className="text-sm text-ink-muted">
            Choisissez d'abord la période : seuls les véhicules libres seront proposés.
          </p>
        ) : vehiclesError ? (
          <Alert tone="error">{vehiclesError}</Alert>
        ) : vehicles === null ? (
          <p className="text-sm text-ink-muted">Recherche des véhicules libres…</p>
        ) : vehicles.length === 0 ? (
          <Alert tone="info">
            Aucun véhicule n'est libre sur toute cette période. Modifiez les dates, ou libérez un
            véhicule depuis sa fiche.
          </Alert>
        ) : (
          <SelectField
            label="Véhicule libre sur la période"
            name="vehicleId"
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            options={vehicleOptions}
            error={form.fieldErrors.vehicleId}
            hint={`${vehicles.length} véhicule${vehicles.length > 1 ? "s" : ""} disponible${vehicles.length > 1 ? "s" : ""}.`}
          />
        )}
        {periodValid && vehicles && vehicles.length > 0 ? null : form.fieldErrors.vehicleId ? (
          <p className="text-sm text-danger">{form.fieldErrors.vehicleId}</p>
        ) : null}
      </section>

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Client</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Rechercher un client"
            type="search"
            name="customerSearch"
            placeholder="Nom, e-mail, téléphone…"
            value={customerQuery}
            onChange={(e) => setCustomerQuery(e.target.value)}
            hint={
              <>
                Nouveau client ?{" "}
                <a href="/pro/clients/nouveau" target="_blank" className="text-brand underline">
                  Créez sa fiche
                </a>{" "}
                puis recherchez-le ici.
              </>
            }
          />
          <SelectField
            label="Client"
            name="customerId"
            value={customerId}
            onChange={(e) => setCustomerId(e.target.value)}
            options={
              customers.length === 0
                ? [{ value: "", label: "Recherchez un client" }]
                : customers.map((c) => ({ value: c.id, label: customerLabel(c) }))
            }
            error={form.fieldErrors.customerId}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold text-ink">Remise du véhicule</h2>
        <fieldset className="grid gap-3 sm:grid-cols-3" aria-label="Mode de remise">
          {modes.map((m) => (
            <label
              key={m}
              className={cn(
                "flex cursor-pointer flex-col gap-1 rounded-md border px-4 py-3 text-sm transition-colors",
                mode === m
                  ? "border-brand bg-brand-soft"
                  : "border-line-strong hover:bg-surface-muted",
              )}
            >
              <span className="flex items-center gap-2 font-medium text-ink">
                <input
                  type="radio"
                  name="handoverMode"
                  value={m}
                  checked={mode === m}
                  onChange={() => setMode(m)}
                  className="accent-[var(--brand)]"
                />
                {HANDOVER_LABELS[m]}
              </span>
              <span className="text-ink-muted">{HANDOVER_DESCRIPTIONS[m]}</span>
            </label>
          ))}
        </fieldset>
        {form.fieldErrors.handoverMode && (
          <p className="text-sm text-danger">{form.fieldErrors.handoverMode}</p>
        )}
        {mode === "delivery" && (
          <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
            <TextField
              label="Adresse de livraison"
              name="deliveryAddress"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              error={form.fieldErrors.deliveryAddress}
            />
            <TextField
              label="Frais de livraison (€)"
              name="deliveryFeeCents"
              inputMode="decimal"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
              error={form.fieldErrors.deliveryFeeCents}
              hint="Tarif de l'agence, modifiable."
            />
          </div>
        )}
      </section>

      <section className="space-y-5">
        <h2 className="text-sm font-semibold text-ink">Prix</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            label="Prix de la location (€ TTC)"
            name="rentalPriceCents"
            inputMode="decimal"
            placeholder="ex. 180"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            error={form.fieldErrors.rentalPriceCents}
            hint="Le prix convenu avec le client. Aucun paiement n'est encaissé ici."
          />
          <div className="rounded-md bg-surface-muted px-4 py-3 text-sm">
            <p className="text-ink-muted">Total à facturer</p>
            <p className="mt-0.5 text-xl font-semibold text-ink tabular-nums" aria-live="polite">
              {total === null ? "—" : formatCents(total)}
            </p>
            {mode === "delivery" && feeCents !== null && feeCents > 0 && priceCents !== null && (
              <p className="text-ink-muted">dont {formatCents(feeCents)} de livraison</p>
            )}
          </div>
        </div>
      </section>

      <div className="space-y-1.5">
        <label htmlFor="booking-notes" className="text-sm font-medium text-ink">
          Notes internes (facultatif)
        </label>
        <textarea
          id="booking-notes"
          name="notes"
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          className={textareaClass}
          placeholder="Siège bébé, heure d'arrivée du train… Visibles uniquement par votre équipe."
        />
      </div>

      <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-6">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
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
