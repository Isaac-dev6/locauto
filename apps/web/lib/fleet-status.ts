import type { PlanningBlock } from "@/lib/bookings";
import { addDays, zonedToIso } from "@/lib/dates";

/**
 * État d'un véhicule à un instant donné, calculé uniquement à partir de ses occupations réelles
 * (réservations, entretiens, indisponibilités). Les plages sont semi-ouvertes [début, fin).
 */
export type VehicleStatus = "available" | "rented" | "maintenance" | "unavailable";

export interface VehicleState {
  status: VehicleStatus;
  /** Fin de l'occupation en cours (retour, fin d'entretien), si le véhicule est occupé. */
  until: string | null;
  /** Prochaine occupation qui commence après l'instant donné. */
  next: { kind: PlanningBlock["kind"]; startsAt: string; label: string | null } | null;
}

export const STATUS_LABELS: Record<VehicleStatus, string> = {
  available: "Disponible",
  rented: "En location",
  maintenance: "Entretien",
  unavailable: "Indisponible",
};

const STATUS_OF: Record<PlanningBlock["kind"], VehicleStatus> = {
  booking: "rented",
  maintenance: "maintenance",
  unavailable: "unavailable",
};

export function vehicleState(blocks: PlanningBlock[], now: Date): VehicleState {
  const t = now.getTime();
  const sorted = [...blocks].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const current = sorted.find((b) => Date.parse(b.startsAt) <= t && t < Date.parse(b.endsAt));
  const upcoming = sorted.find((b) => Date.parse(b.startsAt) > t);
  return {
    status: current ? STATUS_OF[current.kind] : "available",
    until: current ? current.endsAt : null,
    next: upcoming
      ? {
          kind: upcoming.kind,
          startsAt: upcoming.startsAt,
          label: upcoming.booking?.customerName ?? upcoming.note,
        }
      : null,
  };
}

/**
 * Occupation jour par jour sur `days` jours à partir de `firstDay` (AAAA-MM-JJ, dans le fuseau de
 * l'agence) : pour chaque jour, le type de la première occupation qui le touche, ou null.
 */
export function dailyOccupancy(
  blocks: PlanningBlock[],
  firstDay: string,
  days: number,
  timeZone: string,
): Array<{ day: string; kind: PlanningBlock["kind"] | null }> {
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(firstDay, i);
    const start = Date.parse(zonedToIso(`${day}T00:00`, timeZone)!);
    const end = Date.parse(zonedToIso(`${addDays(day, 1)}T00:00`, timeZone)!);
    const hit = blocks.find((b) => Date.parse(b.startsAt) < end && start < Date.parse(b.endsAt));
    return { day, kind: hit?.kind ?? null };
  });
}
