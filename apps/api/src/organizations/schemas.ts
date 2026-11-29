import { z } from "zod";

const role = z.enum(["owner", "manager", "agent", "accountant"]);

export const createOrganizationSchema = z.object({
  /** Lancement réservé aux professionnels : pas de type « particulier » pour l'instant. */
  type: z.enum(["agency", "company", "network"]),
  name: z.string().trim().min(2).max(120),
  legalName: z.string().trim().min(2).max(200).optional(),
  siret: z
    .string()
    .transform((v) => v.replace(/\s/g, ""))
    .pipe(z.string().regex(/^\d{14}$/, { message: "Le SIRET doit contenir 14 chiffres." }))
    .optional(),
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

export const switchOrganizationSchema = z.object({ organizationId: z.uuid() });

export const inviteSchema = z.object({
  email: z
    .email()
    .max(254)
    .transform((v) => v.trim().toLowerCase()),
  role,
});
export type InviteInput = z.infer<typeof inviteSchema>;

export const changeRoleSchema = z.object({ role });

export const acceptInvitationSchema = z.object({ token: z.string().min(20).max(200) });
