"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { AvailabilityCard } from "@/components/fleet/availability-card";
import { Plate } from "@/components/fleet/plate";
import { StatusPill } from "@/components/fleet/status-pill";
import { VehicleSilhouette } from "@/components/fleet/vehicle-silhouette";
import { VehicleForm } from "@/components/fleet/vehicle-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { api, errorMessage } from "@/lib/api";
import type { Planning, PlanningBlock } from "@/lib/bookings";
import { cn } from "@/lib/cn";
import { todayIn } from "@/lib/dates";
import { dailyOccupancy, vehicleState } from "@/lib/fleet-status";
import { usePro } from "@/lib/pro-context";
import {
  CATEGORY_LABELS,
  FUEL_LABELS,
  TRANSMISSION_LABELS,
  formatMileage,
  type Vehicle,
} from "@/lib/vehicles";

const OCCUPANCY_DAYS = 30;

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

  const timeZone = current?.organization.timezone ?? "Europe/Paris";
  const canSeeBookings = can("bookings.read");
  const [blocks, setBlocks] = useState<PlanningBlock[] | null>(null);

  // Occupations des 30 prochains jours, pour l'état du jour et la frise.
  useEffect(() => {
    if (!canSeeBookings) return;
    let cancelled = false;
    const now = new Date();
    const params = new URLSearchParams({
      from: now.toISOString(),
      to: new Date(now.getTime() + OCCUPANCY_DAYS * 86_400_000).toISOString(),
    });
    api<Planning>(`/bookings/planning?${params.toString()}`)
      .then((p) => !cancelled && setBlocks(p.blocks.filter((b) => b.vehicleId === id)))
      .catch(() => !cancelled && setBlocks(null));
    return () => {
      cancelled = true;
    };
  }, [id, canSeeBookings, notice]);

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
    <div className="mx-auto max-w-5xl">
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
              <>
                <Badge tone="brand">En service</Badge>
                {blocks && <StatusPill status={vehicleState(blocks, new Date()).status} />}
              </>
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
          <section
            className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]"
            aria-label="Caractéristiques"
          >
            <figure
              className="flex min-h-56 flex-col justify-end rounded-lg px-6 pt-10 pb-3"
              style={{
                backgroundImage:
                  "radial-gradient(120% 90% at 50% 100%, var(--stage-floor) 0%, var(--stage) 60%)",
              }}
            >
              <VehicleSilhouette
                category={vehicle.category}
                color={vehicle.color}
                className="mx-auto w-[88%] max-w-md"
              />
              <figcaption className="mt-3 text-xs text-ink-subtle">
                Dessin selon la catégorie et la couleur. Les photos de l&apos;agence prendront sa
                place plus tard.
              </figcaption>
            </figure>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <Fact label="Catégorie" value={CATEGORY_LABELS[vehicle.category]} />
              <Fact label="Énergie" value={FUEL_LABELS[vehicle.fuel]} />
              <Fact label="Boîte de vitesses" value={TRANSMISSION_LABELS[vehicle.transmission]} />
              <Fact label="Places" value={String(vehicle.seats)} />
              <Fact label="Couleur" value={vehicle.color ?? "Non renseignée"} />
              <Fact label="Année" value={vehicle.year ? String(vehicle.year) : "Non renseignée"} />
              <Fact label="Kilométrage" value={formatMileage(vehicle.mileageKm)} />
              <Fact
                label="Numéro VIN"
                value={vehicle.vin ?? "Non renseigné"}
                mono={vehicle.vin !== null}
              />
            </dl>
          </section>

          {!retired && blocks && <OccupancyStrip blocks={blocks} timeZone={timeZone} />}

          {vehicle.notes && (
            <Card>
              <CardHeader title="Notes internes" />
              <CardBody>
                <p className="text-sm whitespace-pre-line text-ink">{vehicle.notes}</p>
              </CardBody>
            </Card>
          )}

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

function Fact({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-surface px-3.5 py-3">
      <dt className="text-xs text-ink-subtle">{label}</dt>
      <dd
        className={cn(
          "mt-0.5 font-semibold text-ink",
          mono && "font-mono text-[13px] font-medium break-all",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** Frise des 30 prochains jours : un carré par jour, coloré s'il est occupé. */
function OccupancyStrip({ blocks, timeZone }: { blocks: PlanningBlock[]; timeZone: string }) {
  const days = dailyOccupancy(blocks, todayIn(timeZone), OCCUPANCY_DAYS, timeZone);
  const busy = days.filter((d) => d.kind === "booking").length;
  const label = (day: string) =>
    new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "short" }).format(
      new Date(`${day}T00:00:00Z`),
    );
  return (
    <Card>
      <CardHeader
        title="Les 30 prochains jours"
        description={`${busy} jour${busy > 1 ? "s" : ""} réservé${busy > 1 ? "s" : ""} sur ${OCCUPANCY_DAYS}`}
      />
      <CardBody>
        <ol
          className="grid grid-cols-[repeat(15,minmax(0,1fr))] gap-1 sm:grid-cols-[repeat(30,minmax(0,1fr))]"
          aria-label="Occupation jour par jour"
        >
          {days.map((d) => (
            <li
              key={d.day}
              title={`${label(d.day)} : ${d.kind === "booking" ? "réservé" : d.kind === "maintenance" ? "entretien" : d.kind === "unavailable" ? "indisponible" : "libre"}`}
              className={cn(
                "h-7 rounded-[5px]",
                d.kind === "booking"
                  ? "bg-brand"
                  : d.kind
                    ? "border border-line-strong bg-[repeating-linear-gradient(135deg,var(--surface-muted)_0_4px,var(--surface)_4px_8px)]"
                    : "bg-surface-muted",
              )}
            >
              <span className="sr-only">
                {label(d.day)} :{" "}
                {d.kind === "booking" ? "réservé" : d.kind ? "immobilisé" : "libre"}
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-2 flex justify-between text-xs text-ink-subtle">
          <span>{label(days[0]!.day)}</span>
          <span>{label(days[days.length - 1]!.day)}</span>
        </div>
      </CardBody>
    </Card>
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
