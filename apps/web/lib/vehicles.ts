export type VehicleCategory = "city" | "compact" | "sedan" | "suv" | "minivan" | "van" | "premium";
export type VehicleFuel = "petrol" | "diesel" | "hybrid" | "plugin_hybrid" | "electric" | "lpg";
export type VehicleTransmission = "manual" | "automatic";

export interface Vehicle {
  id: string;
  registration: string;
  make: string;
  model: string;
  category: VehicleCategory;
  fuel: VehicleFuel;
  transmission: VehicleTransmission;
  seats: number;
  year: number | null;
  color: string | null;
  vin: string | null;
  mileageKm: number | null;
  notes: string | null;
  retiredAt: string | null;
  /** Photo principale ajoutée par l'agence, ou `null` : le dessin la remplace alors. */
  coverPhotoId: string | null;
  createdAt: string;
  updatedAt: string;
}

export const CATEGORY_LABELS: Record<VehicleCategory, string> = {
  city: "Citadine",
  compact: "Compacte",
  sedan: "Berline",
  suv: "SUV",
  minivan: "Monospace",
  van: "Utilitaire",
  premium: "Premium",
};

export const FUEL_LABELS: Record<VehicleFuel, string> = {
  petrol: "Essence",
  diesel: "Diesel",
  hybrid: "Hybride",
  plugin_hybrid: "Hybride rechargeable",
  electric: "Électrique",
  lpg: "GPL",
};

export const TRANSMISSION_LABELS: Record<VehicleTransmission, string> = {
  manual: "Manuelle",
  automatic: "Automatique",
};

export const options = <T extends string>(labels: Record<T, string>) =>
  (Object.entries(labels) as Array<[T, string]>).map(([value, label]) => ({ value, label }));

/** « AB123CD » → « AB-123-CD » pour les plaques au format SIV ; les autres restent telles quelles. */
export function formatRegistration(value: string): string {
  const siv = /^([A-Z]{2})(\d{3})([A-Z]{2})$/.exec(value);
  return siv ? `${siv[1]}-${siv[2]}-${siv[3]}` : value;
}

const km = new Intl.NumberFormat("fr-FR");
export function formatMileage(value: number | null): string {
  return value === null ? "Non renseigné" : `${km.format(value)} km`;
}
