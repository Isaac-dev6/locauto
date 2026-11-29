import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { authTokens, sessions, users } from "@locauto/db";
import {
  createTestApp,
  resetTestDatabase,
  sessionCookie,
  tokenFromLastEmail,
  WEB_ORIGIN,
  type TestContext,
} from "./helpers.js";
import { MAX_FAILED_PER_EMAIL } from "../src/identity/identity.service.js";
import { loadEnv } from "../src/config/env.js";

const PASSWORD = "un-mot-de-passe-solide";

describe("authentification", () => {
  let t: TestContext;
  let counter = 0;
  const http = () => request(t.app.getHttpServer());

  /** Crée un compte vérifié et renvoie son e-mail. */
  async function verifiedUser(prefix = "user"): Promise<string> {
    const email = `${prefix}${++counter}@example.fr`;
    await http()
      .post("/auth/signup")
      .send({ email, password: PASSWORD, firstName: "Camille", lastName: "Martin" })
      .expect(202);
    await http()
      .post("/auth/verify-email")
      .send({ token: tokenFromLastEmail(t.mailer, email) })
      .expect(204);
    return email;
  }

  async function login(email: string, password = PASSWORD): Promise<string> {
    const res = await http().post("/auth/login").send({ email, password }).expect(204);
    return sessionCookie(res.headers["set-cookie"]);
  }

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  beforeEach(() => {
    t.mailer.sent.length = 0;
  });

  describe("inscription et vérification de l'e-mail", () => {
    it("envoie un lien de vérification et bloque la connexion tant que l'adresse n'est pas confirmée", async () => {
      const email = "nouvelle@example.fr";
      await http()
        .post("/auth/signup")
        .send({ email, password: PASSWORD, firstName: "Léa", lastName: "Durand" })
        .expect(202);
      expect(t.mailer.sent).toHaveLength(1);
      expect(t.mailer.sent[0]!.subject).toMatch(/Confirmez/);

      const blocked = await http().post("/auth/login").send({ email, password: PASSWORD });
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe("EMAIL_NOT_VERIFIED");

      const token = tokenFromLastEmail(t.mailer, email);
      await http().post("/auth/verify-email").send({ token }).expect(204);
      await http().post("/auth/login").send({ email, password: PASSWORD }).expect(204);

      const reused = await http().post("/auth/verify-email").send({ token });
      expect(reused.status).toBe(400);
      expect(reused.body.code).toBe("INVALID_TOKEN");
    });

    it("ne révèle pas qu'une adresse a déjà un compte", async () => {
      const email = await verifiedUser();
      t.mailer.sent.length = 0;
      const res = await http()
        .post("/auth/signup")
        .send({ email: email.toUpperCase(), password: PASSWORD, firstName: "X", lastName: "Y" });
      expect(res.status).toBe(202);
      expect(t.mailer.sent[0]?.subject).toMatch(/déjà un compte/);
      const rows = await t.db.db
        .select()
        .from(users)
        .where(eq(sql`lower(${users.email})`, email));
      expect(rows).toHaveLength(1);
    });

    it("refuse un mot de passe trop court avec le détail du champ", async () => {
      const res = await http()
        .post("/auth/signup")
        .send({ email: "court@example.fr", password: "court", firstName: "A", lastName: "B" });
      expect(res.status).toBe(422);
      expect(res.body.code).toBe("VALIDATION_FAILED");
      expect(res.body.details).toEqual(
        expect.arrayContaining([expect.objectContaining({ field: "password" })]),
      );
    });

    it("renvoie un lien de vérification à la demande, et invalide l'ancien", async () => {
      const email = "relance@example.fr";
      await http()
        .post("/auth/signup")
        .send({ email, password: PASSWORD, firstName: "Paul", lastName: "Petit" })
        .expect(202);
      const first = tokenFromLastEmail(t.mailer, email);
      await http().post("/auth/verify-email/resend").send({ email }).expect(202);
      const second = tokenFromLastEmail(t.mailer, email);
      expect(second).not.toBe(first);
      expect((await http().post("/auth/verify-email").send({ token: first })).status).toBe(400);
      await http().post("/auth/verify-email").send({ token: second }).expect(204);
    });

    it("refuse un lien expiré", async () => {
      const email = "expire@example.fr";
      await http()
        .post("/auth/signup")
        .send({ email, password: PASSWORD, firstName: "Max", lastName: "Roux" })
        .expect(202);
      const token = tokenFromLastEmail(t.mailer, email);
      await t.db.db.update(authTokens).set({ expiresAt: sql`now() - interval '1 second'` });
      expect((await http().post("/auth/verify-email").send({ token })).status).toBe(400);
    });
  });

  describe("connexion et session", () => {
    it("pose un cookie httpOnly et SameSite=Lax, et ne stocke que le hachage du jeton", async () => {
      const email = await verifiedUser();
      const res = await http().post("/auth/login").send({ email, password: PASSWORD }).expect(204);
      const raw = (res.headers["set-cookie"] as unknown as string[]).join(";");
      expect(raw).toMatch(/HttpOnly/i);
      expect(raw).toMatch(/SameSite=Lax/i);
      const token = sessionCookie(res.headers["set-cookie"]).split("=")[1]!;
      const stored = await t.db.db.select().from(sessions).where(eq(sessions.tokenHash, token));
      expect(stored).toHaveLength(0);
    });

    it("accepte l'e-mail quelle que soit la casse", async () => {
      const email = await verifiedUser();
      await login(email.toUpperCase());
    });

    it("refuse un mauvais mot de passe sans dire si l'e-mail existe", async () => {
      const email = await verifiedUser();
      const wrong = await http().post("/auth/login").send({ email, password: "pas-le-bon-mot" });
      const unknown = await http()
        .post("/auth/login")
        .send({ email: "inconnu@example.fr", password: "pas-le-bon-mot" });
      expect(wrong.status).toBe(401);
      expect(unknown.status).toBe(401);
      expect(wrong.body).toEqual(unknown.body);
    });

    it("donne accès au profil avec la session, et le refuse sans", async () => {
      const email = await verifiedUser();
      const cookie = await login(email);
      const me = await http().get("/auth/me").set("Cookie", cookie).expect(200);
      expect(me.body.user.email).toBe(email);
      expect(me.body.memberships).toEqual([]);
      const anonymous = await http().get("/auth/me");
      expect(anonymous.status).toBe(401);
      expect(anonymous.body.code).toBe("UNAUTHENTICATED");
    });

    it("la déconnexion rend la session inutilisable", async () => {
      const email = await verifiedUser();
      const cookie = await login(email);
      await http().post("/auth/logout").set("Cookie", cookie).expect(204);
      expect((await http().get("/auth/me").set("Cookie", cookie)).status).toBe(401);
    });

    it("refuse une session expirée", async () => {
      const email = await verifiedUser();
      const cookie = await login(email);
      await t.db.db.update(sessions).set({ expiresAt: sql`now() - interval '1 second'` });
      expect((await http().get("/auth/me").set("Cookie", cookie)).status).toBe(401);
    });

    it("liste les sessions et permet d'en fermer une à distance", async () => {
      const email = await verifiedUser();
      const laptop = await login(email);
      const phone = await login(email);
      const list = await http().get("/auth/sessions").set("Cookie", laptop).expect(200);
      expect(list.body).toHaveLength(2);
      const other = list.body.find((s: { current: boolean }) => !s.current);
      await http().delete(`/auth/sessions/${other.id}`).set("Cookie", laptop).expect(204);
      expect((await http().get("/auth/me").set("Cookie", phone)).status).toBe(401);
      await http().get("/auth/me").set("Cookie", laptop).expect(200);
    });

    it("ne permet pas de fermer la session d'un autre utilisateur", async () => {
      const alice = await login(await verifiedUser("alice"));
      const bobEmail = await verifiedUser("bob");
      const bob = await login(bobEmail);
      const bobSessions = await http().get("/auth/sessions").set("Cookie", bob).expect(200);
      const res = await http()
        .delete(`/auth/sessions/${bobSessions.body[0].id}`)
        .set("Cookie", alice);
      expect(res.status).toBe(404);
      await http().get("/auth/me").set("Cookie", bob).expect(200);
    });
  });

  describe("limitation des tentatives", () => {
    it(`bloque après ${MAX_FAILED_PER_EMAIL} échecs, même avec le bon mot de passe`, async () => {
      const email = await verifiedUser();
      for (let i = 0; i < MAX_FAILED_PER_EMAIL; i++) {
        expect(
          (await http().post("/auth/login").send({ email, password: "mauvais-mdp" })).status,
        ).toBe(401);
      }
      const blocked = await http().post("/auth/login").send({ email, password: PASSWORD });
      expect(blocked.status).toBe(429);
      expect(blocked.body.code).toBe("TOO_MANY_ATTEMPTS");
    });
  });

  describe("mot de passe oublié", () => {
    it("répond pareil pour une adresse inconnue, sans envoyer d'e-mail", async () => {
      await http().post("/auth/password/forgot").send({ email: "personne@example.fr" }).expect(202);
      expect(t.mailer.sent).toHaveLength(0);
    });

    it("réinitialise le mot de passe et ferme toutes les sessions", async () => {
      const email = await verifiedUser();
      const cookie = await login(email);
      await http().post("/auth/password/forgot").send({ email }).expect(202);
      const token = tokenFromLastEmail(t.mailer, email);
      const newPassword = "nouveau-mot-de-passe-solide";
      await http().post("/auth/password/reset").send({ token, password: newPassword }).expect(204);

      expect((await http().get("/auth/me").set("Cookie", cookie)).status).toBe(401);
      expect((await http().post("/auth/login").send({ email, password: PASSWORD })).status).toBe(
        401,
      );
      await login(email, newPassword);
      const reused = await http()
        .post("/auth/password/reset")
        .send({ token, password: newPassword });
      expect(reused.status).toBe(400);
    });
  });

  describe("protection contre les requêtes d'un autre site", () => {
    it("refuse une requête de modification venant d'une autre origine", async () => {
      const res = await http()
        .post("/auth/login")
        .set("Origin", "https://site-malveillant.example")
        .send({ email: "a@example.fr", password: PASSWORD });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("FORBIDDEN_ORIGIN");
    });

    it("accepte une requête venant du site Locauto", async () => {
      const email = await verifiedUser();
      await http()
        .post("/auth/login")
        .set("Origin", WEB_ORIGIN)
        .send({ email, password: PASSWORD })
        .expect(204);
    });
  });
});

describe("configuration des e-mails", () => {
  const base = { DATABASE_URL: "postgres://u:p@localhost:5432/db" };

  it("refuse la production sans fournisseur d'e-mail réel", () => {
    expect(() => loadEnv({ ...base, NODE_ENV: "production" })).toThrow(/MAIL_PROVIDER/);
  });

  it("exige la clé Brevo quand Brevo est choisi", () => {
    expect(() => loadEnv({ ...base, MAIL_PROVIDER: "brevo" })).toThrow(/BREVO_API_KEY/);
  });
});
