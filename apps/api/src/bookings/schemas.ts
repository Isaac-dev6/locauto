import { z } from "zod";

export const HANDOVER_MODES = ["agency", "delivery", "self_service"] as const;
export type HandoverMode = (typeof HANDOVER_MODES)[number];

/** 100 000 € : garde-fou contre une faute de frappe (montants en centimes). */
const MAX_CENTS = 10_000_000;

const cents = (label: string) =>
  z
    .number({ message: `${label} : montant invalide.` })
    .int({ message: `${label} : montant en centimes entiers.` })
    .min(0, { message: `${label} : montant négatif impossible.` })
    .max(MAX_CENTS, { message: `${label} : montant trop élevé.` });

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `${max} caractères maximum.` })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

/** Instant ISO 8601 avec fuseau (ex. 2026-12-01T09:00:00+01:00), converti en Date. */
const instant = (label: string) =>
  z
    .string({ message: `${label} manquant.` })
    .pipe(z.iso.datetime({ offset: true, message: `${label} invalide.` }))
    .transform((v) => new Date(v));

const fields = {
  vehicleId: z.uuid({ message: "Choisissez un véhicule." }),
  customerId: z.uuid({ message: "Choisissez un client." }),
  startsAt: instant("Départ"),
  endsAt: instant("Retour"),
  handoverMode: z.enum(HANDOVER_MODES, { message: "Mode de remise invalide." }),
  deliveryAddress: nullableText(300),
  rentalPriceCents: cents("Prix de la location"),
  deliveryFeeCents: cents("Frais de livraison").optional(),
  notes: nullableText(2000),
};

const periodRefinement = (v: { startsAt?: Date; endsAt?: Date }, ctx: z.RefinementCtx) => {
  if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) {
    ctx.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "Le retour doit être après le départ.",
    });
  }
};

export const createBookingSchema = z
  .object({ ...fields, handoverMode: fields.handoverMode.default("agency") })
  .superRefine(periodRefinement);
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const updateBookingSchema = z
  .object(fields)
  .partial()
  .superRefine(periodRefinement)
  .refine((v) => Object.keys(v).length > 0, { message: "Aucune modification." });
export type UpdateBookingInput = z.infer<typeof updateBookingSchema>;

export const cancelBookingSchema = z.object({ reason: nullableText(500) });
export type CancelBookingInput = z.infer<typeof cancelBookingSchema>;

export const BOOKING_SCOPES = ["upcoming", "past", "cancelled", "all"] as const;
export type BookingScope = (typeof BOOKING_SCOPES)[number];

export const listBookingsQuerySchema = z.object({
  scope: z.enum(BOOKING_SCOPES).default("upcoming"),
  vehicleId: z.uuid().optional(),
  customerId: z.uuid().optional(),
  /** Référence, nom du client ou immatriculation (recherche rapide). */
  q: z.string().trim().max(100).optional(),
});
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;

export const availableVehiclesQuerySchema = z
  .object({
    startsAt: instant("Départ"),
    endsAt: instant("Retour"),
    /** Réservation en cours de modification : son propre créneau ne compte pas comme conflit. */
    excludeBookingId: z.uuid().optional(),
  })
  .superRefine(periodRefinement);
export type AvailableVehiclesQuery = z.infer<typeof availableVehiclesQuerySchema>;

export const BLOCK_KINDS = ["maintenance", "unavailable"] as const;

export const createBlockSchema = z
  .object({
    vehicleId: z.uuid({ message: "Choisissez un véhicule." }),
    kind: z.enum(BLOCK_KINDS, { message: "Motif invalide." }),
    startsAt: instant("Début"),
    endsAt: instant("Fin"),
    note: nullableText(500),
  })
  .superRefine((v, ctx) => {
    if (v.endsAt <= v.startsAt) {
      ctx.addIssue({
        code: "custom",
        path: ["endsAt"],
        message: "La fin doit être après le début.",
      });
    }
  });
export type CreateBlockInput = z.infer<typeof createBlockSchema>;

export const listBlocksQuerySchema = z.object({ vehicleId: z.uuid() });

export const bookingSettingsSchema = z
  .object({
    handoverAgency: z.boolean(),
    handoverDelivery: z.boolean(),
    handoverSelfService: z.boolean(),
    deliveryFeeCents: cents("Frais de livraison"),
  })
  .refine((v) => v.handoverAgency || v.handoverDelivery || v.handoverSelfService, {
    path: ["handoverAgency"],
    message: "Proposez au moins un mode de remise.",
  });
export type BookingSettingsInput = z.infer<typeof bookingSettingsSchema>;

/** Le planning couvre au plus 62 jours, pour garder des réponses légères. */
export const PLANNING_MAX_DAYS = 62;

export const planningQuerySchema = z
  .object({ from: instant("Début"), to: instant("Fin") })
  .superRefine((v, ctx) => {
    if (v.to <= v.from) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "La fin doit être après le début." });
    } else if (v.to.getTime() - v.from.getTime() > PLANNING_MAX_DAYS * 86_400_000) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: `Le planning couvre au plus ${PLANNING_MAX_DAYS} jours.`,
      });
    }
  });
export type PlanningQuery = z.infer<typeof planningQuerySchema>;

/** Une journée (ou un mois) de l'agence, bornes calculées côté écran dans son fuseau. */
export const dashboardRangeSchema = z
  .object({ from: instant("Début"), to: instant("Fin") })
  .superRefine((v, ctx) => {
    if (v.to <= v.from) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "La fin doit être après le début." });
    } else if (v.to.getTime() - v.from.getTime() > 32 * 86_400_000) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "Période de 32 jours au plus." });
    }
  });
export type DashboardRange = z.infer<typeof dashboardRangeSchema>;
