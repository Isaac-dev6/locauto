"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Plate } from "@/components/fleet/plate";
import { VehicleThumb } from "@/components/fleet/vehicle-silhouette";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { api, errorMessage } from "@/lib/api";
import {
  BOOKING_STEPS,
  addDaysLocal,
  errorsOfStep,
  firstStepWithError,
  postalAddress,
  type BookingStep,
} from "@/lib/booking-steps";
import {
  HANDOVER_DESCRIPTIONS,
  HANDOVER_LABELS,
  enabledModes,
  type AvailableVehicle,
  type BookingSettings,
  type HandoverMode,
} from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { customerName, formatPhone, type Customer } from "@/lib/customers";
import { formatDateTime, formatDuration, isoToZoned, zonedToIso } from "@/lib/dates";
import { centsToInput, formatCents, parseEuros } from "@/lib/money";
import { useSubmit } from "@/lib/use-submit";
import {
  CATEGORY_LABELS,
  FUEL_LABELS,
  TRANSMISSION_LABELS,
  formatRegistration,
} from "@/lib/vehicles";
import type { BookingPayload } from "./booking-form";

const textareaClass =
  "block w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-subtle focus:border-focus focus:outline-none focus:ring-2 focus:ring-focus/30";

const DURATIONS = [
  { days: 1, label: "1 jour" },
  { days: 2, label: "2 jours" },
  { days: 3, label: "3 jours" },
  { days: 7, label: "1 semaine" },
];

/** Demain (ou dans `days` jours) à 9 h, heure de l'agence. */
function defaultLocal(days: number, timeZone: string): string {
  const today = isoToZoned(new Date().toISOString(), timeZone).slice(0, 10);
  return addDaysLocal(`${today}T09:00`, days);
}

/**
 * Nouvelle réservation en quatre étapes (dates, véhicule, client, remise et prix), avec un
 * récapitulatif toujours visible. Rien n'est enregistré avant la dernière étape : c'est à ce
 * moment que l'API bloque le véhicule (contrainte d'exclusion, ADR 0004).
 */
export function BookingWizard({
  settings,
  timeZone,
  canCreateCustomer,
  initialCustomerId,
  initialVehicleId,
  initialDay,
  onSubmit,
  onCancel,
}: {
  settings: BookingSettings;
  timeZone: string;
  canCreateCustomer: boolean;
  initialCustomerId?: string;
  initialVehicleId?: string;
  initialDay?: string;
  onSubmit: (payload: BookingPayload) => Promise<void>;
  onCancel: () => void;
}) {
  const form = useSubmit();
  const modes = useMemo(() => enabledModes(settings), [settings]);
  const [step, setStep] = useState<BookingStep>(0);
  const [reached, setReached] = useState<BookingStep>(0);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const heading = useRef<HTMLHeadingElement>(null);

  const validDay = initialDay && /^\d{4}-\d{2}-\d{2}$/.test(initialDay) ? initialDay : null;
  const [start, setStart] = useState(validDay ? `${validDay}T09:00` : defaultLocal(1, timeZone));
  const [end, setEnd] = useState(
    validDay ? addDaysLocal(`${validDay}T09:00`, 1) : defaultLocal(2, timeZone),
  );
  const [vehicleId, setVehicleId] = useState(initialVehicleId ?? "");
  const [vehicles, setVehicles] = useState<AvailableVehicle[] | null>(null);
  const [vehiclesError, setVehiclesError] = useState<string | null>(null);

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [mode, setMode] = useState<HandoverMode>(modes[0] ?? "agency");
  const [address, setAddress] = useState("");
  const [fee, setFee] = useState(centsToInput(settings.deliveryFeeCents));
  const [price, setPrice] = useState("");
  const [notes, setNotes] = useState("");

  const startsAt = zonedToIso(start, timeZone);
  const endsAt = zonedToIso(end, timeZone);
  const periodValid = startsAt !== null && endsAt !== null && endsAt > startsAt;
  const vehicle = vehicles?.find((v) => v.id === vehicleId) ?? null;

  // Véhicules libres sur toute la période choisie.
  useEffect(() => {
    if (!periodValid) {
      setVehicles(null);
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({ startsAt: startsAt!, endsAt: endsAt! });
    api<AvailableVehicle[]>(`/bookings/available-vehicles?${params.toString()}`)
      .then((list) => {
        if (cancelled) return;
        setVehicles(list);
        setVehiclesError(null);
        // Un véhicule choisi qui n'est plus libre sur les nouvelles dates est retiré.
        setVehicleId((current) => (list.some((v) => v.id === current) ? current : ""));
      })
      .catch((e: unknown) => !cancelled && setVehiclesError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [periodValid, startsAt, endsAt]);

  // Client présélectionné (depuis sa fiche).
  useEffect(() => {
    if (!initialCustomerId) return;
    api<Customer>(`/customers/${initialCustomerId}`)
      .then(setCustomer)
      .catch(() => undefined);
  }, [initialCustomerId]);

  // Livraison : l'adresse du client est proposée, modifiable.
  useEffect(() => {
    if (mode === "delivery" && customer && !address) setAddress(postalAddress(customer));
    // Seulement au choix du mode ou du client : une adresse saisie n’est jamais écrasée.
  }, [mode, customer]);

  const priceCents = parseEuros(price);
  const feeCents = mode === "delivery" ? parseEuros(fee) : 0;
  const total = priceCents !== null && feeCents !== null ? priceCents + feeCents : null;

  function validate(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!startsAt) errors.startsAt = "Indiquez la date et l'heure de départ.";
    if (!endsAt) errors.endsAt = "Indiquez la date et l'heure de retour.";
    else if (startsAt && endsAt <= startsAt) errors.endsAt = "Le retour doit être après le départ.";
    if (!vehicleId) errors.vehicleId = "Choisissez un véhicule libre sur cette période.";
    if (!customer) errors.customerId = "Choisissez le client, ou créez sa fiche.";
    if (priceCents === null)
      errors.rentalPriceCents = "Indiquez le prix en euros (ex. 180 ou 180,50).";
    if (mode === "delivery") {
      if (!address.trim()) errors.deliveryAddress = "Indiquez l'adresse de livraison.";
      if (feeCents === null)
        errors.deliveryFeeCents = "Indiquez les frais en euros (0 si offerts).";
    }
    return errors;
  }

  // Erreurs renvoyées par l'API : on revient à l'étape concernée.
  useEffect(() => {
    const target = firstStepWithError(form.fieldErrors);
    if (target !== null) setStep(target);
  }, [form.fieldErrors]);

  function goTo(target: BookingStep) {
    setStep(target);
    setReached((r) => (target > r ? target : r));
    requestAnimationFrame(() => heading.current?.focus());
  }

  function next() {
    const errors = errorsOfStep(validate(), step);
    setLocalErrors(errors);
    if (Object.keys(errors).length > 0) return;
    if (step < 3) goTo((step + 1) as BookingStep);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (step < 3) {
      next();
      return;
    }
    const errors = validate();
    setLocalErrors(errors);
    const target = firstStepWithError(errors);
    if (target !== null) {
      setStep(target);
      return;
    }
    void form.run(() =>
      onSubmit({
        vehicleId,
        customerId: customer!.id,
        startsAt: startsAt!,
        endsAt: endsAt!,
        handoverMode: mode,
        deliveryAddress: mode === "delivery" ? address.trim() : null,
        rentalPriceCents: priceCents!,
        ...(mode === "delivery" ? { deliveryFeeCents: feeCents! } : {}),
        notes: notes.trim() || null,
      }),
    );
  }

  const errors = { ...form.fieldErrors, ...localErrors };
  const primaryLabel = step < 3 ? "Continuer" : "Enregistrer la réservation";

  return (
    <form
      onSubmit={submit}
      onChange={(e) => {
        form.clearField(e);
        const name = (e.target as unknown as HTMLInputElement).name;
        if (name in localErrors) setLocalErrors(({ [name]: _removed, ...rest }) => rest);
      }}
      noValidate
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start"
    >
      <div className="min-w-0 space-y-5">
        <Stepper step={step} reached={reached} onSelect={goTo} />
        {form.message && <Alert tone="error">{form.message}</Alert>}

        <section
          aria-labelledby="etape-titre"
          className="rounded-lg border border-line/70 bg-surface p-5 shadow-card sm:p-7"
        >
          <h2
            id="etape-titre"
            ref={heading}
            tabIndex={-1}
            className="font-display text-xl font-bold tracking-[-0.02em] text-ink outline-none"
          >
            {
              [
                "Quand part la voiture ?",
                "Quelle voiture ?",
                "Pour quel client ?",
                "Remise et prix",
              ][step]
            }
          </h2>

          <div className="mt-5">
            {step === 0 && (
              <div className="space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <TextField
                    label="Départ"
                    type="datetime-local"
                    name="startsAt"
                    value={start}
                    onChange={(e) => setStart(e.target.value)}
                    error={errors.startsAt}
                  />
                  <TextField
                    label="Retour"
                    type="datetime-local"
                    name="endsAt"
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                    error={errors.endsAt}
                    hint={periodValid ? `Durée : ${formatDuration(startsAt!, endsAt!)}` : undefined}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-ink-muted">Durée rapide :</span>
                  {DURATIONS.map((d) => {
                    const target = addDaysLocal(start, d.days);
                    return (
                      <button
                        key={d.days}
                        type="button"
                        aria-pressed={end === target}
                        onClick={() => {
                          setEnd(target);
                          setLocalErrors(({ endsAt: _e, ...rest }) => rest);
                        }}
                        className={cn(
                          "h-8 rounded-full border px-3.5 text-sm transition-colors",
                          end === target
                            ? "border-brand bg-brand text-on-brand"
                            : "border-line-strong text-ink hover:bg-surface-muted",
                        )}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                {periodValid && vehicles && (
                  <p className="text-sm text-ink-muted">
                    {vehicles.length === 0
                      ? "Aucun véhicule n'est libre sur toute cette période."
                      : `${vehicles.length} véhicule${vehicles.length > 1 ? "s" : ""} libre${vehicles.length > 1 ? "s" : ""} sur ces dates.`}
                  </p>
                )}
              </div>
            )}

            {step === 1 && (
              <VehicleStep
                vehicles={vehicles}
                error={vehiclesError}
                selected={vehicleId}
                onSelect={setVehicleId}
                fieldError={errors.vehicleId}
              />
            )}

            {step === 2 && (
              <CustomerStep
                selected={customer}
                onSelect={setCustomer}
                canCreate={canCreateCustomer}
                fieldError={errors.customerId}
              />
            )}

            {step === 3 && (
              <div className="space-y-6">
                <fieldset className="grid gap-3 sm:grid-cols-3">
                  <legend className="mb-3 text-sm font-medium text-ink">Mode de remise</legend>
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
                {errors.handoverMode && (
                  <p className="text-sm text-danger">{errors.handoverMode}</p>
                )}
                {mode === "delivery" && (
                  <div className="grid gap-5 sm:grid-cols-[2fr_1fr]">
                    <TextField
                      label="Adresse de livraison"
                      name="deliveryAddress"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      error={errors.deliveryAddress}
                      hint={
                        customer && postalAddress(customer)
                          ? "Adresse de la fiche client, modifiable."
                          : undefined
                      }
                    />
                    <TextField
                      label="Frais de livraison (€)"
                      name="deliveryFeeCents"
                      inputMode="decimal"
                      value={fee}
                      onChange={(e) => setFee(e.target.value)}
                      error={errors.deliveryFeeCents}
                      hint="Tarif de l'agence, modifiable."
                    />
                  </div>
                )}
                <TextField
                  label="Prix de la location (€ TTC)"
                  name="rentalPriceCents"
                  inputMode="decimal"
                  placeholder="ex. 180"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  error={errors.rentalPriceCents}
                  hint="Le prix convenu avec le client. Aucun paiement n'est encaissé ici."
                />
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
              </div>
            )}
          </div>

          <div className="mt-7 flex flex-wrap items-center gap-3 border-t border-line pt-5">
            {step > 0 ? (
              <Button
                type="button"
                variant="secondary"
                onClick={() => goTo((step - 1) as BookingStep)}
              >
                Étape précédente
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={onCancel}>
                Annuler
              </Button>
            )}
            {/* Sur téléphone, le bouton principal est ici ; sur ordinateur, dans le récapitulatif. */}
            <div className="ml-auto lg:hidden">
              <Button type="submit" loading={form.pending}>
                {primaryLabel}
              </Button>
            </div>
          </div>
        </section>
      </div>

      <aside
        aria-label="Récapitulatif"
        className="rounded-lg bg-deep p-5 text-on-deep shadow-pop lg:sticky lg:top-6"
      >
        <p className="text-[11px] font-semibold tracking-[0.1em] text-deep-muted uppercase">
          Récapitulatif
        </p>
        {vehicle ? (
          <div className="mt-3 flex items-center gap-3">
            <VehicleThumb
              category={vehicle.category}
              color={vehicle.color}
              vehicleId={vehicle.id}
              photoId={vehicle.coverPhotoId}
              className="w-24 shrink-0"
            />
            <span className="min-w-0">
              <span className="block truncate font-display text-lg font-bold">
                {vehicle.make} {vehicle.model}
              </span>
              <span className="text-sm text-deep-muted">
                {formatRegistration(vehicle.registration)}
              </span>
            </span>
          </div>
        ) : (
          <p className="mt-3 text-sm text-deep-muted">Aucun véhicule choisi.</p>
        )}
        <dl className="mt-4 divide-y divide-deep-line text-sm">
          <SummaryRow label="Départ" editLabel="Modifier les dates" onEdit={() => goTo(0)}>
            {startsAt ? formatDateTime(startsAt, timeZone) : "—"}
          </SummaryRow>
          <SummaryRow label="Retour">{endsAt ? formatDateTime(endsAt, timeZone) : "—"}</SummaryRow>
          <SummaryRow label="Durée">
            {periodValid ? formatDuration(startsAt!, endsAt!) : "—"}
          </SummaryRow>
          <SummaryRow
            label="Client"
            editLabel="Modifier le client"
            onEdit={reached >= 2 ? () => goTo(2) : undefined}
          >
            {customer ? customerName(customer) : "—"}
          </SummaryRow>
          <SummaryRow
            label="Remise"
            editLabel="Modifier la remise et le prix"
            onEdit={reached >= 3 ? () => goTo(3) : undefined}
          >
            {HANDOVER_LABELS[mode]}
          </SummaryRow>
          <SummaryRow label="Location">
            {priceCents !== null ? formatCents(priceCents) : "—"}
          </SummaryRow>
          {mode === "delivery" && (
            <SummaryRow label="Livraison">
              {feeCents !== null ? formatCents(feeCents) : "—"}
            </SummaryRow>
          )}
        </dl>
        <div className="mt-3 flex items-baseline justify-between border-t border-deep-line pt-4">
          <span className="text-sm text-deep-muted">Total à facturer</span>
          <span
            className="font-display text-2xl font-bold tabular-nums"
            aria-live="polite"
            data-testid="total"
          >
            {total === null ? "—" : formatCents(total)}
          </span>
        </div>
        <p className="mt-1 text-xs text-deep-muted">Aucun paiement n&apos;est encaissé ici.</p>
        <div className="mt-5 hidden lg:block">
          <Button type="submit" className="w-full" loading={form.pending}>
            {primaryLabel}
          </Button>
        </div>
      </aside>
    </form>
  );
}

function Stepper({
  step,
  reached,
  onSelect,
}: {
  step: BookingStep;
  reached: BookingStep;
  onSelect: (s: BookingStep) => void;
}) {
  return (
    <ol aria-label="Étapes" className="grid grid-cols-4 gap-2">
      {BOOKING_STEPS.map((label, i) => {
        const current = i === step;
        const done = i < step || i <= reached;
        return (
          <li key={label}>
            <button
              type="button"
              disabled={i > reached}
              onClick={() => onSelect(i as BookingStep)}
              aria-current={current ? "step" : undefined}
              className="group flex w-full flex-col gap-1.5 text-left disabled:cursor-default"
            >
              <span
                className={cn(
                  "h-1 rounded-full transition-colors",
                  current ? "bg-brand" : done ? "bg-brand/40" : "bg-line",
                )}
              />
              <span
                className={cn(
                  "truncate text-xs font-medium sm:text-sm",
                  current
                    ? "text-ink"
                    : done
                      ? "text-ink-muted group-hover:text-ink"
                      : "text-ink-subtle",
                )}
              >
                <span className="tabular-nums">{i + 1}.</span> {label}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function SummaryRow({
  label,
  children,
  onEdit,
  editLabel,
}: {
  label: string;
  children: ReactNode;
  onEdit?: () => void;
  editLabel?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-2">
      <dt className="text-deep-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium">
        {children}
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="ml-2 text-xs font-normal text-deep-accent underline-offset-2 hover:underline"
            aria-label={editLabel ?? `Modifier ${label.toLowerCase()}`}
          >
            Modifier
          </button>
        )}
      </dd>
    </div>
  );
}

function VehicleStep({
  vehicles,
  error,
  selected,
  onSelect,
  fieldError,
}: {
  vehicles: AvailableVehicle[] | null;
  error: string | null;
  selected: string;
  onSelect: (id: string) => void;
  fieldError?: string;
}) {
  if (error) return <Alert tone="error">{error}</Alert>;
  if (vehicles === null) {
    return <p className="text-sm text-ink-muted">Recherche des véhicules libres…</p>;
  }
  if (vehicles.length === 0) {
    return (
      <Alert tone="info">
        Aucun véhicule n&apos;est libre sur toute cette période. Revenez aux dates pour les
        modifier, ou libérez un véhicule depuis sa fiche.
      </Alert>
    );
  }
  return (
    <fieldset>
      <legend className="mb-3 text-sm text-ink-muted">
        {vehicles.length} véhicule{vehicles.length > 1 ? "s" : ""} libre
        {vehicles.length > 1 ? "s" : ""} sur toute la période.
      </legend>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-3">
        {vehicles.map((v) => (
          <label
            key={v.id}
            className={cn(
              "flex cursor-pointer flex-col gap-2.5 rounded-lg border p-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand",
              selected === v.id
                ? "border-brand bg-brand-soft"
                : "border-line-strong hover:bg-surface-muted",
            )}
          >
            <input
              type="radio"
              name="vehicleId"
              value={v.id}
              checked={selected === v.id}
              onChange={() => onSelect(v.id)}
              className="sr-only"
              aria-label={`${v.make} ${v.model}, ${formatRegistration(v.registration)}`}
            />
            <VehicleThumb
              category={v.category}
              color={v.color}
              vehicleId={v.id}
              photoId={v.coverPhotoId}
              className="w-full"
            />
            <span className="flex flex-col items-start gap-1.5 px-1">
              <span className="w-full truncate font-semibold text-ink">
                {v.make} {v.model}
              </span>
              <Plate value={v.registration} />
            </span>
            <span className="px-1 pb-1 text-xs text-ink-muted">
              {CATEGORY_LABELS[v.category]} · {FUEL_LABELS[v.fuel]} ·{" "}
              {TRANSMISSION_LABELS[v.transmission]} · {v.seats} places
            </span>
          </label>
        ))}
      </div>
      {fieldError && <p className="mt-3 text-sm text-danger">{fieldError}</p>}
    </fieldset>
  );
}

function CustomerStep({
  selected,
  onSelect,
  canCreate,
  fieldError,
}: {
  selected: Customer | null;
  onSelect: (c: Customer) => void;
  canCreate: boolean;
  fieldError?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Customer[] | null>(null);
  const [creating, setCreating] = useState(false);

  // Clients actifs correspondant à la recherche (les plus récents quand elle est vide).
  useEffect(() => {
    let cancelled = false;
    const q = query.trim();
    const timer = setTimeout(
      () => {
        const params = new URLSearchParams({ status: "active", ...(q ? { q } : {}) });
        api<Customer[]>(`/customers?${params.toString()}`)
          .then((list) => !cancelled && setResults(list.slice(0, 8)))
          .catch(() => !cancelled && setResults([]));
      },
      q ? 200 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const list =
    selected && results && !results.some((c) => c.id === selected.id)
      ? [selected, ...results]
      : (results ?? []);

  if (creating) {
    return (
      <QuickCustomer
        onCancel={() => setCreating(false)}
        onCreated={(c) => {
          onSelect(c);
          setResults((r) => [c, ...(r ?? [])]);
          setCreating(false);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <TextField
            label="Rechercher un client"
            type="search"
            name="customerSearch"
            placeholder="Nom, entreprise, e-mail, téléphone…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        {canCreate && (
          <Button type="button" variant="secondary" onClick={() => setCreating(true)}>
            Nouveau client
          </Button>
        )}
      </div>
      {results === null ? (
        <p className="text-sm text-ink-muted">Chargement des clients…</p>
      ) : list.length === 0 ? (
        <p className="text-sm text-ink-muted">
          {query.trim() ? "Aucun client ne correspond." : "Aucun client pour l'instant."}
          {canCreate && " Créez sa fiche avec « Nouveau client »."}
        </p>
      ) : (
        <fieldset>
          <legend className="sr-only">Client</legend>
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line-strong">
            {list.map((c) => (
              <li key={c.id}>
                <label
                  className={cn(
                    "flex cursor-pointer items-center gap-3 px-4 py-3 transition-colors has-[:focus-visible]:bg-surface-muted",
                    selected?.id === c.id ? "bg-brand-soft" : "hover:bg-surface-muted",
                  )}
                >
                  <input
                    type="radio"
                    name="customerId"
                    value={c.id}
                    checked={selected?.id === c.id}
                    onChange={() => onSelect(c)}
                    className="accent-[var(--brand)]"
                  />
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-bold text-ink-muted"
                    aria-hidden="true"
                  >
                    {`${c.firstName[0] ?? ""}${c.lastName[0] ?? ""}`.toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-ink">
                      {customerName(c)}
                      {c.companyName && (
                        <span className="font-normal text-ink-muted"> · {c.companyName}</span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-ink-muted">
                      {[c.email, formatPhone(c.phone)].filter(Boolean).join(" · ") ||
                        "Pas de coordonnées"}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      {fieldError && <p className="text-sm text-danger">{fieldError}</p>}
    </div>
  );
}

/** Fiche client minimale, créée sans quitter la réservation (complétable ensuite). */
function QuickCustomer({
  onCreated,
  onCancel,
}: {
  onCreated: (c: Customer) => void;
  onCancel: () => void;
}) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function create() {
    const local: Record<string, string> = {};
    if (!firstName.trim()) local.firstName = "Indiquez le prénom.";
    if (!lastName.trim()) local.lastName = "Indiquez le nom.";
    setErrors(local);
    setMessage(null);
    if (Object.keys(local).length > 0) return;
    setPending(true);
    try {
      const created = await api<Customer>("/customers", {
        body: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim() || null,
          phone: phone.trim() || null,
        },
      });
      onCreated(created);
    } catch (e) {
      const fields =
        e && typeof e === "object" && "fieldErrors" in e
          ? (e as { fieldErrors: () => Record<string, string> }).fieldErrors()
          : {};
      setErrors(fields);
      setMessage(
        Object.keys(fields).length > 0 ? "Corrigez les champs indiqués." : errorMessage(e),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div
      className="space-y-5"
      role="group"
      aria-label="Nouveau client"
      onKeyDown={(e) => {
        // Entrée crée le client au lieu de passer à l'étape suivante.
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") {
          e.preventDefault();
          void create();
        }
      }}
    >
      <p className="text-sm text-ink-muted">
        Une fiche minimale suffit pour réserver. Vous pourrez ajouter le permis et l&apos;adresse
        depuis la fiche du client.
      </p>
      {message && <Alert tone="error">{message}</Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField
          label="Prénom"
          name="firstName"
          value={firstName}
          onChange={(e) => setFirstName(e.target.value)}
          error={errors.firstName}
          autoComplete="off"
        />
        <TextField
          label="Nom"
          name="lastName"
          value={lastName}
          onChange={(e) => setLastName(e.target.value)}
          error={errors.lastName}
          autoComplete="off"
        />
        <TextField
          label="E-mail (facultatif)"
          name="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
          autoComplete="off"
        />
        <TextField
          label="Téléphone (facultatif)"
          name="phone"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={errors.phone}
          autoComplete="off"
        />
      </div>
      <div className="flex gap-3">
        <Button type="button" onClick={() => void create()} loading={pending}>
          Créer et choisir ce client
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Revenir à la liste
        </Button>
      </div>
    </div>
  );
}
