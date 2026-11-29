import { sql } from "drizzle-orm";
import { createDb, type DbHandle } from "../src/client.js";
import { runMigrations } from "../src/migrate.js";
import { organizations } from "../src/schema.js";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://locauto:locauto@localhost:5432/locauto_test";

/** Repart d'une base vide puis applique toutes les migrations. */
export async function resetTestDatabase(): Promise<void> {
  const handle = createDb(TEST_DATABASE_URL);
  try {
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS drizzle CASCADE`);
    await handle.db.execute(sql`DROP SCHEMA IF EXISTS public CASCADE`);
    await handle.db.execute(sql`CREATE SCHEMA public`);
  } finally {
    await handle.close();
  }
  await runMigrations(TEST_DATABASE_URL);
}

export function openTestDb(): DbHandle {
  return createDb(TEST_DATABASE_URL);
}

export async function createOrganization(handle: DbHandle, name: string): Promise<string> {
  const [org] = await handle.db
    .insert(organizations)
    .values({ type: "agency", name })
    .returning({ id: organizations.id });
  if (!org) throw new Error("organisation non créée");
  return org.id;
}
