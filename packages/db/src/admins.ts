/**
 * Gestion des administrateurs de la plateforme (équipe Locauto).
 * Volontairement absente de l'interface : on n'ajoute un administrateur qu'avec un accès direct à la base,
 * via `pnpm admin grant <email>` (voir docs/adr/0012-administration.md).
 */
import { fileURLToPath } from "node:url";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { createDb, type Database } from "./client.js";
import { platformAdmins, users } from "./schema.js";

/** Donne l'accès administrateur au compte de cette adresse. Le compte doit exister et être confirmé. */
export async function grantPlatformAdmin(db: Database, email: string): Promise<void> {
  const [user] = await db
    .select({ id: users.id, verified: users.emailVerifiedAt })
    .from(users)
    .where(sql`lower(${users.email}) = lower(${email.trim()})`);
  if (!user) throw new Error(`aucun compte pour ${email}`);
  if (!user.verified) throw new Error(`le compte ${email} n'a pas confirmé son adresse e-mail`);
  await db.insert(platformAdmins).values({ userId: user.id }).onConflictDoNothing();
}

/** Retire l'accès administrateur. Renvoie faux si le compte n'était pas administrateur. */
export async function revokePlatformAdmin(db: Database, email: string): Promise<boolean> {
  const rows = await db
    .delete(platformAdmins)
    .where(
      sql`${platformAdmins.userId} in (select ${users.id} from ${users} where lower(${users.email}) = lower(${email.trim()}))`,
    )
    .returning({ userId: platformAdmins.userId });
  return rows.length > 0;
}

export async function listPlatformAdmins(db: Database): Promise<string[]> {
  const rows = await db
    .select({ email: users.email })
    .from(platformAdmins)
    .innerJoin(users, eq(users.id, platformAdmins.userId))
    .orderBy(users.email);
  return rows.map((r) => r.email);
}

const USAGE =
  "Utilisation : pnpm admin grant <email> | pnpm admin revoke <email> | pnpm admin list";

async function main(args: string[]): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquante (voir .env.example).");
  const [command, email] = args;
  const handle = createDb(url);
  try {
    if (command === "grant" && email) {
      await grantPlatformAdmin(handle.db, email);
      console.log(`${email} a désormais accès à l'administration.`);
    } else if (command === "revoke" && email) {
      const removed = await revokePlatformAdmin(handle.db, email);
      console.log(
        removed
          ? `${email} n'a plus accès à l'administration.`
          : `${email} n'était pas administrateur.`,
      );
    } else if (command === "list") {
      const emails = await listPlatformAdmins(handle.db);
      console.log(emails.length ? emails.join("\n") : "Aucun administrateur.");
    } else {
      console.log(USAGE);
      process.exitCode = 1;
    }
  } finally {
    await handle.close();
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
