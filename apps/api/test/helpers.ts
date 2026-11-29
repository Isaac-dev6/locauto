import "reflect-metadata";
import { sql } from "drizzle-orm";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { createDb, runMigrations, type DbHandle } from "@locauto/db";
import { createApp } from "../src/bootstrap.js";
import { loadEnv } from "../src/config/env.js";
import { ConsoleMailer, MAILER } from "../src/mail/mailer.js";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://locauto:locauto@localhost:5432/locauto_test";

export const WEB_ORIGIN = "http://localhost:3000";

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

export interface TestContext {
  app: NestExpressApplication;
  mailer: ConsoleMailer;
  db: DbHandle;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestContext> {
  const app = await createApp(
    loadEnv({ NODE_ENV: "test", DATABASE_URL: TEST_DATABASE_URL, WEB_ORIGIN }),
  );
  await app.init();
  const db = createDb(TEST_DATABASE_URL);
  return {
    app,
    mailer: app.get<ConsoleMailer>(MAILER),
    db,
    close: async () => {
      await app.close();
      await db.close();
    },
  };
}

/** Extrait le jeton du dernier lien envoyé à une adresse. */
export function tokenFromLastEmail(mailer: ConsoleMailer, to: string): string {
  const message = [...mailer.sent].reverse().find((m) => m.to === to);
  const match = message?.text.match(/token=([A-Za-z0-9_-]+)/);
  if (!match?.[1]) throw new Error(`aucun lien trouvé dans les e-mails envoyés à ${to}`);
  return match[1];
}

/** Récupère la valeur « nom=valeur » du cookie de session dans une réponse. */
export function sessionCookie(setCookie: string[] | string | undefined): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const cookie = list.find((c) => c.startsWith("locauto_session="));
  if (!cookie) throw new Error("cookie de session absent");
  return cookie.split(";")[0]!;
}

export const TEST_PASSWORD = "un-mot-de-passe-solide";

/** Crée un compte confirmé, le connecte et renvoie le cookie de session. */
export async function signupAndLogin(
  t: TestContext,
  email: string,
  firstName = "Camille",
): Promise<string> {
  const server = t.app.getHttpServer();
  const { default: request } = await import("supertest");
  await request(server)
    .post("/auth/signup")
    .send({ email, password: TEST_PASSWORD, firstName, lastName: "Test" })
    .expect(202);
  await request(server)
    .post("/auth/verify-email")
    .send({ token: tokenFromLastEmail(t.mailer, email) })
    .expect(204);
  const res = await request(server)
    .post("/auth/login")
    .send({ email, password: TEST_PASSWORD })
    .expect(204);
  return sessionCookie(res.headers["set-cookie"]);
}
