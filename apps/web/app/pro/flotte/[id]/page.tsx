"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AvailabilityCard } from "@/components/fleet/availability-card";
import { Plate } from "@/components/fleet/plate";
import { VehicleForm } from "@/components/fleet/vehicle-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { api, errorMessage } from "@/lib/api";
import { usePro } from "@/lib/pro-context";
import {
  CATEGORY_LABELS,
  FUEL_LABELS,
  TRANSMISSION_LABELS,
  formatMileage,
  type Vehicle,
} from "@/lib/vehicles";

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
});

export default function VehiclePage() {
  const { id } = useParams<{ id: string }>();
  const { can, current } = usePro();
  const canManage = can("fleet.manage");
  const [vehicle, setVehicle] = useState<Vehicle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setVehicle(await api<Vehicle>(`/fleet/vehicles/${id}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <>
        <Alert tone="error">{error}</Alert>
        <p className="mt-4 text-sm">
          <TextLink href="/pro/flotte">← Retour à la flotte</TextLink>
        </p>
      </>
    );
  }
  if (!vehicle) return <p className="text-sm text-ink-muted">Chargement…</p>;

  const retired = vehicle.retiredAt !== null;

  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-3 text-sm">
        <TextLink href="/pro/flotte">← Flotte</TextLink>
      </p>
      <PageHeader
        title={`${vehicle.make} ${vehicle.model}`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Plate value={vehicle.registration} />
            {retired ? (
              <Badge>Retiré le {dateFormat.format(new Date(vehicle.retiredAt!))}</Badge>
            ) : (
              <Badge tone="brand">En service</Badge>
            )}
          </span>
        }
        actions={
          canManage && !editing ? (
            <Button
              variant="secondary"
              onClick={() => {
                setNotice(null);
                setEditing(true);
              }}
            >
              Modifier
            </Button>
          ) : undefined
        }
      />

      {notice && (
        <Alert tone="success" className="mb-6">
          {notice}
        </Alert>
      )}

      {editing ? (
        <Card>
          <CardBody className="sm:p-8">
            <VehicleForm
              vehicle={vehicle}
              submitLabel="Enregistrer"
              onCancel={() => setEditing(false)}
              onSubmit={async (payload) => {
                const updated = await api<Vehicle>(`/fleet/vehicles/${vehicle.id}`, {
                  method: "PATCH",
                  body: payload,
                });
                setVehicle(updated);
                setEditing(false);
                setNotice("Modifications enregistrées.");
              }}
            />
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <CardHeader title="Caractéristiques" />
            <CardBody>
              <dl className="grid gap-x-6 gap-y-5 text-sm sm:grid-cols-3">
                <Item label="Catégorie" value={CATEGORY_LABELS[vehicle.category]} />
                <Item label="Énergie" value={FUEL_LABELS[vehicle.fuel]} />
                <Item label="Boîte de vitesses" value={TRANSMISSION_LABELS[vehicle.transmission]} />
                <Item label="Places" value={String(vehicle.seats)} />
                <Item
                  label="Année"
                  value={vehicle.year ? String(vehicle.year) : "Non renseignée"}
                />
                <Item label="Couleur" value={vehicle.color ?? "Non renseignée"} />
                <Item label="Kilométrage" value={formatMileage(vehicle.mileageKm)} />
                <Item label="Numéro VIN" value={vehicle.vin ?? "Non renseigné"} mono />
              </dl>
              {vehicle.notes && (
                <div className="mt-6 border-t border-line pt-5">
                  <p className="text-sm text-ink-subtle">Notes internes</p>
                  <p className="mt-1 text-sm whitespace-pre-line text-ink">{vehicle.notes}</p>
                </div>
              )}
            </CardBody>
          </Card>

          {!retired && (
            <AvailabilityCard
              vehicleId={vehicle.id}
              timeZone={current?.organization.timezone ?? "Europe/Paris"}
              canManage={canManage}
            />
          )}

          {canManage && (
            <RetireCard
              retired={retired}
              onToggle={async () => {
                const updated = await api<Vehicle>(
                  `/fleet/vehicles/${vehicle.id}/${retired ? "reinstate" : "retire"}`,
                  { method: "POST" },
                );
                setVehicle(updated);
                setNotice(
                  retired
                    ? "Le véhicule est de nouveau en service."
                    : "Le véhicule a été retiré de la flotte.",
                );
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Item({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-ink-subtle">{label}</dt>
      <dd className={mono ? "mt-0.5 break-all text-ink tabular-nums" : "mt-0.5 text-ink"}>
        {value}
      </dd>
    </div>
  );
}

function RetireCard({ retired, onToggle }: { retired: boolean; onToggle: () => Promise<void> }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      await onToggle();
      setConfirming(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        title={retired ? "Remettre en service" : "Retirer de la flotte"}
        description={
          retired
            ? "Le véhicule redeviendra disponible pour votre équipe."
            : "Vendu, accidenté ou hors d'usage : le véhicule n'apparaîtra plus dans la flotte en service, mais sa fiche et son historique sont conservés."
        }
      />
      <CardBody className="flex flex-wrap items-center gap-3">
        {error && (
          <Alert tone="error" className="w-full">
            {error}
          </Alert>
        )}
        {retired ? (
          <Button variant="secondary" loading={busy} onClick={() => void run()}>
            Remettre en service
          </Button>
        ) : confirming ? (
          <>
            <Button variant="danger" loading={busy} onClick={() => void run()}>
              Confirmer le retrait
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
              Garder en service
            </Button>
          </>
        ) : (
          <Button variant="danger" onClick={() => setConfirming(true)}>
            Retirer de la flotte
          </Button>
        )}
      </CardBody>
    </Card>
  );
}
