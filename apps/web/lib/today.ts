import type { Booking, Planning } from "@/lib/bookings";

/**
 * Calculs de l'accueil « Aujourd'hui », uniquement à partir des données réelles de l'agence :
 * réservations confirmées du jour et occupations du planning. Rien n'est inventé ni estimé.
 */

export interface Movement {
  kind: "departure" | "return";
  at: string;
  booking: Booking;
}

/** Départs et retours du jour, réunis dans l'ordre chronologique. */
export function movementsOfDay(departures: Booking[], returns: Booking[]): Movement[] {
  return [
    ...departures.map((b) => ({ kind: "departure" as const, at: b.startsAt, booking: b })),
    ...returns.map((b) => ({ kind: "return" as const, at: b.endsAt, booking: b })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || (a.kind === "return" ? -1 : 1));
}

export interface Task {
  id: string;
  title: string;
  detail: string | null;
  /** Heure de l'action (ISO), quand elle en a une. */
  at: string | null;
  href: string;
}

interface Window {
  from: string;
  to: string;
}

const within = (iso: string, w: Window) =>
  Date.parse(w.from) <= Date.parse(iso) && Date.parse(iso) < Date.parse(w.to);

/**
 * Ce que l'agence a à préparer, déduit des réservations et du planning :
 * - livraisons à domicile du jour (adresse du client) ;
 * - remises autonomes du jour (clés à déposer dans la boîte) ;
 * - immobilisations (entretien, indisponibilité) qui commencent aujourd'hui ;
 * - départs du lendemain, pour préparer les véhicules ;
 * - premier véhicule à ajouter, tant que la flotte est vide.
 */
export function todayTasks({
  fleetSize,
  departures,
  planning,
  today,
  tomorrow,
}: {
  fleetSize: number;
  departures: Booking[];
  planning: Planning | null;
  today: Window;
  tomorrow: Window;
}): Task[] {
  const tasks: Task[] = [];
  if (fleetSize === 0) {
    return [
      {
        id: "first-vehicle",
        title: "Ajouter votre premier véhicule",
        detail: "Aucun véhicule pour l'instant.",
        at: null,
        href: "/pro/flotte/nouveau",
      },
    ];
  }
  const vehicleName = (b: Booking) => `${b.vehicle.make} ${b.vehicle.model}`;

  for (const b of departures) {
    if (b.handoverMode === "delivery") {
      tasks.push({
        id: `delivery-${b.id}`,
        title: "Livraison chez le client",
        detail: [vehicleName(b), b.deliveryAddress].filter(Boolean).join(" · "),
        at: b.startsAt,
        href: `/pro/reservations/${b.id}`,
      });
    } else if (b.handoverMode === "self_service") {
      tasks.push({
        id: `keys-${b.id}`,
        title: "Clés à déposer dans la boîte",
        detail: `${vehicleName(b)} · ${b.reference}`,
        at: b.startsAt,
        href: `/pro/reservations/${b.id}`,
      });
    }
  }

  if (planning) {
    const vehicles = new Map(planning.vehicles.map((v) => [v.id, v]));
    for (const block of planning.blocks) {
      if (block.kind === "booking" || !within(block.startsAt, today)) continue;
      const v = vehicles.get(block.vehicleId);
      if (!v) continue;
      tasks.push({
        id: `block-${block.id}`,
        title: block.kind === "maintenance" ? "Entretien" : "Immobilisation",
        detail: [`${v.make} ${v.model}`, block.note].filter(Boolean).join(" · "),
        at: block.startsAt,
        href: `/pro/flotte/${v.id}`,
      });
    }
  }

  tasks.sort((a, b) => Date.parse(a.at ?? "") - Date.parse(b.at ?? ""));

  if (planning) {
    const tomorrowDepartures = planning.blocks.filter(
      (b) => b.kind === "booking" && within(b.startsAt, tomorrow),
    ).length;
    if (tomorrowDepartures > 0) {
      tasks.push({
        id: "tomorrow",
        title:
          tomorrowDepartures > 1
            ? `${tomorrowDepartures} véhicules à préparer pour demain`
            : "1 véhicule à préparer pour demain",
        detail: "Voir les départs dans le planning",
        at: null,
        href: "/pro/planning",
      });
    }
  }

  return tasks;
}

/** Heure décimale (8.5 = 8 h 30) d'un instant, dans le fuseau de l'agence. */
export function localHour(iso: string, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return get("hour") + get("minute") / 60;
}

export interface TimelineItem {
  movement: Movement;
  hour: number;
  /** Ligne de la frise (0, 1 ou 2) : deux étiquettes proches ne se chevauchent pas. */
  lane: number;
  /** En fin de journée, l'étiquette s'étend vers la gauche de son heure pour rester visible. */
  alignEnd: boolean;
}

/**
 * Frise de la journée : plage horaire affichée (7 h – 21 h, élargie si un mouvement en sort) et
 * répartition des étiquettes sur trois lignes. `gap` est la durée, en heures, couverte par une étiquette.
 */
export function dayTimeline(
  movements: Movement[],
  timeZone: string,
  gap = 3.5,
): { start: number; end: number; items: TimelineItem[] } {
  const hours = movements.map((m) => localHour(m.at, timeZone));
  const start = Math.max(0, Math.min(7, ...hours.map(Math.floor)));
  const end = Math.min(24, Math.max(21, ...hours.map((h) => Math.ceil(h + 0.01))));
  const lanes: Array<Array<[number, number]>> = [[], [], []];
  const items = movements.map((movement, i) => {
    const hour = hours[i]!;
    const alignEnd = (hour - start) / (end - start) > 0.78;
    const span: [number, number] = alignEnd ? [hour - gap, hour] : [hour, hour + gap];
    const free = (lane: Array<[number, number]>) =>
      lane.every(([a, b]) => span[1] <= a || b <= span[0]);
    let lane = lanes.findIndex(free);
    // Journée très chargée : on reprend la ligne qui s'est libérée le plus tôt.
    if (lane === -1) {
      const ends = lanes.map((l) => Math.max(...l.map(([, b]) => b)));
      lane = ends.indexOf(Math.min(...ends));
    }
    lanes[lane]!.push(span);
    return { movement, hour, lane, alignEnd };
  });
  return { start, end, items };
}
