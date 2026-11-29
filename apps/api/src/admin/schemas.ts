import { z } from "zod";

export const listOrganizationsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["all", "active", "suspended"]).default("all"),
});
export type ListOrganizationsQuery = z.infer<typeof listOrganizationsQuerySchema>;

export const suspendOrganizationSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Indiquez le motif de la suspension.")
    .max(500, "500 caractères au maximum."),
});
export type SuspendOrganizationInput = z.infer<typeof suspendOrganizationSchema>;
