"use client";

import { useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextField } from "@/components/ui/field";
import { api, errorMessage } from "@/lib/api";
import {
  HANDOVER_DESCRIPTIONS,
  HANDOVER_LABELS,
  type BookingSettings,
  type HandoverMode,
} from "@/lib/bookings";
import { centsToInput, parseEuros } from "@/lib/money";
import { usePro } from "@/lib/pro-context";
import { useSubmit } from "@/lib/use-submit";

const MODE_KEYS: Array<[HandoverMode, keyof BookingSettings]> = [
  ["agency", "handoverAgency"],
  ["delivery", "handoverDelivery"],
  ["self_service", "handoverSelfService"],
];

export default function SettingsPage() {
  const { can } = usePro();
  const canEdit = can("pricing.manage");
  const [settings, setSettings] = useState<BookingSettings | null>(null);
  const [fee, setFee] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const form = useSubmit();

  useEffect(() => {
    api<BookingSettings>("/bookings/settings")
      .then((s) => {
        setSettings(s);
        setFee(centsToInput(s.deliveryFeeCents));
      })
      .catch((e) => setLoadError(errorMessage(e)));
  }, []);

  if (!can("bookings.read")) {
    return <Alert tone="error">Votre rôle ne permet pas de consulter les réglages.</Alert>;
  }
  if (loadError) return <Alert tone="error">{loadError}</Alert>;
  if (!settings) return <p className="text-sm text-ink-muted">Chargement…</p>;

  function submit(event: FormEvent) {
    event.preventDefault();
    setSaved(false);
    const errors: Record<string, string> = {};
    const deliveryFeeCents = parseEuros(fee);
    if (deliveryFeeCents === null)
      errors.deliveryFeeCents = "Indiquez un montant en euros (0 si offert).";
    if (
      !settings!.handoverAgency &&
      !settings!.handoverDelivery &&
      !settings!.handoverSelfService
    ) {
      errors.handoverAgency = "Proposez au moins un mode de remise.";
    }
    void form.run(async () => {
      const updated = await api<BookingSettings>("/bookings/settings", {
        method: "PUT",
        body: { ...settings, deliveryFeeCents },
      });
      setSettings(updated);
      setSaved(true);
    }, errors);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Réglages" description="Ce que votre agence propose à ses clients." />
      <Card>
        <CardHeader
          title="Remise du véhicule"
          description="Les modes que votre équipe pourra choisir à chaque réservation."
        />
        <CardBody>
          <form onSubmit={submit} onChange={form.clearField} noValidate className="space-y-6">
            {form.message && <Alert tone="error">{form.message}</Alert>}
            {saved && <Alert tone="success">Réglages enregistrés.</Alert>}
            {!canEdit && (
              <Alert tone="info">
                Seuls le propriétaire et les gestionnaires peuvent modifier ces réglages.
              </Alert>
            )}
            <fieldset className="space-y-3" aria-label="Modes de remise proposés">
              {MODE_KEYS.map(([mode, key]) => (
                <label
                  key={mode}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-line-strong px-4 py-3"
                >
                  <input
                    type="checkbox"
                    name="handoverAgency"
                    className="mt-1 accent-[var(--brand)]"
                    checked={settings[key] as boolean}
                    disabled={!canEdit}
                    onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
                  />
                  <span>
                    <span className="block font-medium text-ink">{HANDOVER_LABELS[mode]}</span>
                    <span className="block text-sm text-ink-muted">
                      {HANDOVER_DESCRIPTIONS[mode]}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            {form.fieldErrors.handoverAgency && (
              <p className="text-sm text-danger">{form.fieldErrors.handoverAgency}</p>
            )}
            {settings.handoverSelfService && (
              <p className="text-sm text-ink-muted">
                Remise autonome : Locauto fournit le code de réservation ; la boîte à clés et son
                ouverture restent gérées par votre agence.
              </p>
            )}
            <div className="max-w-xs">
              <TextField
                label="Frais de livraison par défaut (€ TTC)"
                name="deliveryFeeCents"
                inputMode="decimal"
                value={fee}
                disabled={!canEdit}
                onChange={(e) => setFee(e.target.value)}
                error={form.fieldErrors.deliveryFeeCents}
                hint="Proposés à chaque livraison, modifiables réservation par réservation."
              />
            </div>
            {canEdit && (
              <div className="flex justify-end border-t border-line pt-6">
                <Button type="submit" loading={form.pending}>
                  Enregistrer
                </Button>
              </div>
            )}
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
