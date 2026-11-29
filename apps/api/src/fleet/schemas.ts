import { z } from "zod";

export const VEHICLE_CATEGORIES = [
  "city",
  "compact",
  "sedan",
  "suv",
  "minivan",
  "van",
  "premium",
] as const;
export const VEHICLE_FUELS = [
  "petrol",
  "diesel",
  "hybrid",
  "plugin_hybrid",
  "electric",
  "lpg",
] as const;
export const VEHICLE_TRANSMISSIONS = ["manual", "automatic"] as const;

/** « ab-123 cd » → « AB123CD ». Formats acceptés : SIV (AB-123-CD), FNI (123 ABC 75), étrangers courts. */
export function normalizeRegistration(value: string): string {
  return value.toUpperCase().replace(/[\s.-]/g, "");
}

const registration = z
  .string()
  .transform(normalizeRegistration)
  .pipe(
    z.string().regex(/^[A-Z0-9]{2,12}$/, {
      message: "Immatriculation invalide : lettres et chiffres uniquement (ex. AB-123-CD).",
    }),
  );

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const currentYear = new Date().getFullYear();

const fields = {
  registration,
  make: z.string().trim().min(1, { message: "Indiquez la marque." }).max(60),
  model: z.string().trim().min(1, { message: "Indiquez le modèle." }).max(80),
  category: z.enum(VEHICLE_CATEGORIES),
  fuel: z.enum(VEHICLE_FUELS),
  transmission: z.enum(VEHICLE_TRANSMISSIONS),
  seats: z
    .number()
    .int()
    .min(1, { message: "Entre 1 et 9 places." })
    .max(9, { message: "Entre 1 et 9 places." }),
  year: z
    .number()
    .int()
    .min(1950, { message: "Année invalide." })
    .max(currentYear + 1, { message: "Année invalide." })
    .nullable()
    .optional(),
  color: optionalText(40),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .string()
        .regex(/^[A-HJ-NPR-Z0-9]{17}$/, {
          message: "Le numéro VIN contient 17 caractères (sans I, O ni Q).",
        })
        .nullable(),
    )
    .nullable()
    .optional(),
  mileageKm: z
    .number()
    .int()
    .min(0, { message: "Kilométrage invalide." })
    .max(2_000_000, { message: "Kilométrage invalide." })
    .nullable()
    .optional(),
  notes: optionalText(2000),
};

export const createVehicleSchema = z.object({
  ...fields,
  category: fields.category.default("compact"),
  fuel: fields.fuel.default("petrol"),
  transmission: fields.transmission.default("manual"),
  seats: fields.seats.default(5),
});
export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;

export const updateVehicleSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Aucune modification." });
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;

export const listVehiclesQuerySchema = z.object({
  status: z.enum(["active", "retired", "all"]).default("active"),
});
