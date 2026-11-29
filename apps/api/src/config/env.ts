import { z } from "zod";

/** Variables d'environnement de l'API, validées au démarrage : l'API refuse de démarrer si elles sont invalides. */
const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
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
