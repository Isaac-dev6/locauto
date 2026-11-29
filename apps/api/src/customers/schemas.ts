import { z } from "zod";

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { message: `${max} caractères maximum.` })
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

/** Date calendaire passée (AAAA-MM-JJ), postérieure au 1er janvier 1900. */
const pastDate = (label: string) =>
  z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .string()
        .regex(isoDate, { message: `${label} invalide.` })
        .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), {
          message: `${label} invalide.`,
        })
        .refine((v) => v >= "1900-01-01" && v <= new Date().toISOString().slice(0, 10), {
          message: `${label} invalide.`,
        })
        .nullable(),
    )
    .nullable()
    .optional();

const countryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/, { message: "Code pays à deux lettres (ex. FR)." });

const fields = {
  firstName: z.string().trim().min(1, { message: "Indiquez le prénom." }).max(100),
  lastName: z.string().trim().min(1, { message: "Indiquez le nom." }).max(100),
  companyName: nullableText(200),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .transform((v) => (v === "" ? null : v))
    .pipe(z.email({ message: "Adresse e-mail invalide." }).max(254).nullable())
    .nullable()
    .optional(),
  phone: z
    .string()
    .transform((v) => v.replace(/[\s.()-]/g, ""))
    .transform((v) => (v === "" ? null : v))
    .pipe(
      z
        .string()
        .regex(/^\+?\d{6,15}$/, { message: "Numéro de téléphone invalide." })
        .nullable(),
    )
    .nullable()
    .optional(),
  birthDate: pastDate("Date de naissance"),
  addressLine: nullableText(200),
  postalCode: nullableText(12),
  city: nullableText(100),
  country: countryCode,
  licenseNumber: nullableText(30),
  licenseIssuedOn: pastDate("Date d'obtention du permis"),
  licenseCountry: countryCode.nullable().optional(),
  notes: nullableText(2000),
};

export const createCustomerSchema = z.object({ ...fields, country: fields.country.default("FR") });
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;

export const updateCustomerSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, { message: "Aucune modification." });
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;

export const listCustomersQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["active", "archived", "all"]).default("active"),
});
export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
