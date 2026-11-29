import type { VehicleCategory, VehicleFuel, VehicleTransmission } from "@/lib/vehicles";
export type HandoverMode = "agency" | "delivery" | "self_service";
export type BookingStatus = "confirmed" | "cancelled";

export interface Booking {
  id: string;
  reference: string;
  vehicleId: string;
  customerId: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  handoverMode: HandoverMode;
  deliveryAddress: string | null;
  rentalPriceCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  notes: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  createdAt: string;
  vehicle: {
    id: string;
    registration: string;
    make: string;
    model: string;
    category: VehicleCategory;
    color: string | null;
    coverPhotoId: string | null;
  };
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    companyName: string | null;
    email: string | null;
    phone: string | null;
  };
}

export interface BookingSettings {
  handoverAgency: boolean;
  handoverDelivery: boolean;
  handoverSelfService: boolean;
  deliveryFeeCents: number;
}

export interface AvailableVehicle {
  id: string;
  registration: string;
  make: string;
  model: string;
  category: VehicleCategory;
  transmission: VehicleTransmission;
  fuel: VehicleFuel;
  seats: number;
  color: string | null;
  coverPhotoId: string | null;
}

export interface AvailabilityBlock {
  id: string;
  kind: "booking" | "maintenance" | "unavailable";
  note: string | null;
  startsAt: string;
  endsAt: string;
  bookingId: string | null;
  bookingReference: string | null;
}

export const HANDOVER_LABELS: Record<HandoverMode, string> = {
  agency: "Retrait en agence",
  delivery: "Livraison à domicile",
  self_service: "Remise autonome",
};

export const HANDOVER_DESCRIPTIONS: Record<HandoverMode, string> = {
  agency: "Le client vient chercher le véhicule au comptoir.",
  delivery: "Vous livrez le véhicule à l'adresse du client, avec des frais de livraison.",
  self_service:
    "Le client récupère les clés sans agent (boîte à clés), en présentant son code de réservation.",
};

export const BLOCK_LABELS: Record<AvailabilityBlock["kind"], string> = {
  booking: "Réservation",
  maintenance: "Entretien",
  unavailable: "Indisponible",
};

export function enabledModes(settings: BookingSettings): HandoverMode[] {
  return [
    ...(settings.handoverAgency ? (["agency"] as const) : []),
    ...(settings.handoverDelivery ? (["delivery"] as const) : []),
    ...(settings.handoverSelfService ? (["self_service"] as const) : []),
  ];
}

export interface PlanningBlock {
  id: string;
  vehicleId: string;
  kind: AvailabilityBlock["kind"];
  note: string | null;
  startsAt: string;
  endsAt: string;
  booking: {
    id: string;
    reference: string;
    handoverMode: HandoverMode;
    customerName: string;
  } | null;
}

export interface Planning {
  vehicles: Array<{
    id: string;
    registration: string;
    make: string;
    model: string;
    category: VehicleCategory;
    color: string | null;
    coverPhotoId: string | null;
  }>;
  blocks: PlanningBlock[];
}
