import { z } from "zod";

/** Variables d'environnement de l'API, validées au démarrage : l'API refuse de démarrer si elles sont invalides. */
const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    API_PORT: z.coerce.number().int().positive().default(4000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** Adresse du site web : sert aux liens dans les e-mails et au contrôle d'origine des requêtes. */
    WEB_ORIGIN: z.url().default("http://localhost:3000"),
    /** `console` n'envoie rien : les e-mails sont seulement écrits dans les journaux (développement et tests). */
    MAIL_PROVIDER: z.enum(["console", "brevo"]).default("console"),
    BREVO_API_KEY: z.string().min(1).optional(),
    /** Mode console uniquement : écrit aussi chaque e-mail dans ce fichier (une ligne JSON), pour les tests de bout en bout. */
    MAIL_OUTBOX_FILE: z.string().min(1).optional(),
    MAIL_FROM_EMAIL: z.email().default("no-reply@locauto.local"),
    MAIL_FROM_NAME: z.string().min(1).default("Locauto"),
  })
  .superRefine((env, ctx) => {
    if (env.MAIL_PROVIDER === "brevo" && !env.BREVO_API_KEY) {
      ctx.addIssue({
        code: "custom",
        path: ["BREVO_API_KEY"],
        message: "obligatoire quand MAIL_PROVIDER=brevo",
      });
    }
    if (env.NODE_ENV === "production" && env.MAIL_PROVIDER === "console") {
      ctx.addIssue({
        code: "custom",
        path: ["MAIL_PROVIDER"],
        message: "en production, les e-mails doivent réellement partir (MAIL_PROVIDER=brevo)",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `${i.path.join(".")} : ${i.message}`).join(", ");
    throw new Error(`Configuration invalide (${details}). Voir .env.example.`);
  }
  return parsed.data;
}

export const ENV = Symbol("ENV");
