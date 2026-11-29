/**
 * Applique les migrations SQL du dossier `drizzle/` à la base désignée par DATABASE_URL.
 * Utilisation : `pnpm db:migrate` depuis la racine du dépôt.
 */
import { fileURLToPath } from "node:url";
import path from "node:path";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { createDb } from "./client.js";

export async function runMigrations(connectionString: string): Promise<void> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const migrationsFolder = path.resolve(here, "../drizzle");
  const handle = createDb(connectionString);
  try {
    await migrate(handle.db, { migrationsFolder });
  } finally {
    await handle.close();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("DATABASE_URL manquante (voir .env.example).");
    process.exit(1);
  }
  runMigrations(url)
    .then(() => console.log("Migrations appliquées."))
    .catch((error: unknown) => {
      console.error("Échec des migrations :", error);
      process.exit(1);
    });
}
