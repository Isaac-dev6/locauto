/**
 * Étapes de la nouvelle réservation : chaque champ appartient à une étape, et chaque étape se
 * vérifie avant de passer à la suivante. Les mêmes règles sont revérifiées par l'API.
 */

export const BOOKING_STEPS = ["Dates", "Véhicule", "Client", "Remise et prix"] as const;
export type BookingStep = 0 | 1 | 2 | 3;

const FIELD_STEP: Record<string, BookingStep> = {
  startsAt: 0,
  endsAt: 0,
  vehicleId: 1,
  customerId: 2,
};

/** Étape où se corrige un champ (erreurs renvoyées par l'API comprises). */
export function stepOfField(field: string): BookingStep {
  return FIELD_STEP[field] ?? 3;
}

/** Première étape qui contient une erreur, ou `null`. */
export function firstStepWithError(errors: Record<string, string>): BookingStep | null {
  const steps = Object.keys(errors).map(stepOfField);
  return steps.length === 0 ? null : (Math.min(...steps) as BookingStep);
}

/** Erreurs d'une seule étape. */
export function errorsOfStep(errors: Record<string, string>, step: BookingStep) {
  return Object.fromEntries(Object.entries(errors).filter(([f]) => stepOfField(f) === step));
}

/** « 2026-12-01T09:00 » décalé de `n` jours, même heure (saisie dans le fuseau de l'agence). */
export function addDaysLocal(local: string, n: number): string {
  const [day, time] = local.split("T");
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return `${d.toISOString().slice(0, 10)}T${time ?? "09:00"}`;
}

/** Adresse postale d'un client sur une ligne, pour préremplir une livraison. */
export function postalAddress(c: {
  addressLine: string | null;
  postalCode: string | null;
  city: string | null;
}): string {
  const town = [c.postalCode, c.city].filter(Boolean).join(" ");
  return [c.addressLine, town].filter(Boolean).join(", ");
}
