"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SelectField, TextField } from "@/components/ui/field";
import { api, errorMessage } from "@/lib/api";
import { BLOCK_LABELS, type AvailabilityBlock } from "@/lib/bookings";
import { formatDateTime, zonedToIso } from "@/lib/dates";
import { useSubmit } from "@/lib/use-submit";

/** Occupations à venir d'un véhicule : réservations, entretiens, immobilisations. */
export function AvailabilityCard({
  vehicleId,
  timeZone,
  canManage,
}: {
  vehicleId: string;
  timeZone: string;
  canManage: boolean;
}) {
  const [blocks, setBlocks] = useState<AvailabilityBlock[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setBlocks(await api<AvailabilityBlock[]>(`/availability/blocks?vehicleId=${vehicleId}`));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [vehicleId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(id: string) {
    try {
      await api(`/availability/blocks/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Card>
      <CardHeader
        title="Disponibilités"
        description="Réservations et indisponibilités à venir. Un véhicule occupé ne peut pas être réservé sur la même période."
        actions={
          canManage && !adding ? (
            <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
              Bloquer une période
            </Button>
          ) : undefined
        }
      />
      <CardBody className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {adding && (
          <BlockForm
            vehicleId={vehicleId}
            timeZone={timeZone}
            onCancel={() => setAdding(false)}
            onCreated={async () => {
              setAdding(false);
              await load();
            }}
          />
        )}
        {blocks === null ? (
          <p className="text-sm text-ink-muted">Chargement…</p>
        ) : blocks.length === 0 ? (
          <p className="text-sm text-ink-muted">Libre : aucune occupation à venir.</p>
        ) : (
          <ul
            className="divide-y divide-line rounded-md border border-line"
            aria-label="Occupations à venir"
          >
            {blocks.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
              >
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <Badge tone={b.kind === "booking" ? "brand" : "neutral"}>
                      {BLOCK_LABELS[b.kind]}
                    </Badge>
                    {b.bookingId && (
                      <Link
                        href={`/pro/reservations/${b.bookingId}`}
                        className="font-mono font-semibold text-ink underline-offset-2 hover:underline"
                      >
                        {b.bookingReference}
                      </Link>
                    )}
                    {b.note && <span className="truncate text-ink-muted">{b.note}</span>}
                  </span>
                  <span className="mt-1 block text-ink-muted">
                    {formatDateTime(b.startsAt, timeZone)} → {formatDateTime(b.endsAt, timeZone)}
                  </span>
                </span>
                {canManage && b.kind !== "booking" && (
                  <Button variant="ghost" size="sm" onClick={() => void remove(b.id)}>
                    Lever
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function BlockForm({
  vehicleId,
  timeZone,
  onCancel,
  onCreated,
}: {
  vehicleId: string;
  timeZone: string;
  onCancel: () => void;
  onCreated: () => Promise<void>;
}) {
  const form = useSubmit();
  const [kind, setKind] = useState("maintenance");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [note, setNote] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const startsAt = zonedToIso(start, timeZone);
    const endsAt = zonedToIso(end, timeZone);
    const errors: Record<string, string> = {};
    if (!startsAt) errors.startsAt = "Indiquez le début.";
    if (!endsAt) errors.endsAt = "Indiquez la fin.";
    else if (startsAt && endsAt <= startsAt) errors.endsAt = "La fin doit être après le début.";
    void form.run(async () => {
      await api("/availability/blocks", {
        method: "POST",
        body: { vehicleId, kind, startsAt, endsAt, note: note.trim() || null },
      });
      await onCreated();
    }, errors);
  }

  return (
    <form
      onSubmit={submit}
      onChange={form.clearField}
      noValidate
      className="space-y-4 rounded-md border border-line bg-surface-muted/40 p-4"
    >
      {form.message && <Alert tone="error">{form.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label="Motif"
          name="kind"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          options={[
            { value: "maintenance", label: "Entretien" },
            { value: "unavailable", label: "Indisponible (autre)" },
          ]}
        />
        <TextField
          label="Précision (facultatif)"
          name="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="ex. Vidange, carrosserie"
        />
        <TextField
          label="Début"
          type="datetime-local"
          name="startsAt"
          value={start}
          onChange={(e) => setStart(e.target.value)}
          error={form.fieldErrors.startsAt}
        />
        <TextField
          label="Fin"
          type="datetime-local"
          name="endsAt"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
          error={form.fieldErrors.endsAt ?? form.fieldErrors.vehicleId}
        />
      </div>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Annuler
        </Button>
        <Button type="submit" loading={form.pending}>
          Bloquer la période
        </Button>
      </div>
    </form>
  );
}
