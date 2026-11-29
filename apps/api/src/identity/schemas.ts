import { z } from "zod";

const email = z
  .email({ message: "Adresse e-mail invalide." })
  .max(254)
  .transform((v) => v.trim().toLowerCase());

/** 10 caractères minimum (recommandation ANSSI/CNIL pour un mot de passe seul), 128 maximum. */
export const password = z
  .string()
  .min(10, { message: "Le mot de passe doit contenir au moins 10 caractères." })
  .max(128, { message: "Le mot de passe doit contenir au plus 128 caractères." });

const name = z.string().trim().min(1).max(100);

export const signupSchema = z.object({
  email,
  password,
  firstName: name,
  lastName: name,
});
export type SignupInput = z.infer<typeof signupSchema>;

export const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
export type LoginInput = z.infer<typeof loginSchema>;

export const tokenSchema = z.object({ token: z.string().min(20).max(200) });

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password });
