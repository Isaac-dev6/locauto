import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import pg from "pg";
import * as schema from "./schema.js";

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export interface DbHandle {
  db: Database;
  pool: pg.Pool;
  close: () => Promise<void>;
}

/** Ouvre un pool de connexions PostgreSQL et l'instance Drizzle associée. */
export function createDb(connectionString: string): DbHandle {
  const pool = new pg.Pool({ connectionString, max: 10 });
  const db = drizzle(pool, { schema });
  return { db, pool, close: () => pool.end() };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Exécute `fn` dans une transaction limitée à une organisation.
 *
 * La variable de session `app.organization_id` est lue par les politiques de Row-Level Security :
 * à l'intérieur de `fn`, seules les lignes de cette organisation sont visibles et modifiables.
 * Hors de `withTenant`, la variable est vide et les tables protégées n'exposent aucune ligne.
 */
export async function withTenant<T>(
  db: Database,
  organizationId: string,
  fn: (tx: Transaction) => Promise<T>,
): Promise<T> {
  if (!UUID_RE.test(organizationId)) {
    throw new Error("withTenant : identifiant d'organisation invalide");
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.organization_id', ${organizationId}, true)`);
    return fn(tx);
  });
}

function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  // Drizzle enveloppe l'erreur du pilote dans `cause`.
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

/** Vrai si l'erreur vient d'une contrainte d'exclusion (ex. deux blocages qui se chevauchent). */
export function isExclusionViolation(error: unknown): boolean {
  return pgErrorCode(error) === "23P01";
}

/** Vrai si l'erreur vient d'une contrainte d'unicité (ex. immatriculation déjà présente dans la flotte). */
export function isUniqueViolation(error: unknown): boolean {
  return pgErrorCode(error) === "23505";
}
