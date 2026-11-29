import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { auditLogs, withTenant } from "@locauto/db";
import {
  createTestApp,
  resetTestDatabase,
  signupAndLogin,
  tokenFromLastEmail,
  type TestContext,
} from "./helpers.js";

describe("organisations, rôles et invitations", () => {
  let t: TestContext;
  let n = 0;
  const http = () => request(t.app.getHttpServer());
  const email = (p: string) => `${p}${++n}@example.fr`;

  async function createOrg(cookie: string, name = "Agence du Port") {
    const res = await http()
      .post("/organizations")
      .set("Cookie", cookie)
      .send({ type: "agency", name });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  /** Le propriétaire invite `inviteeEmail` avec `role` ; l'invité crée son compte et accepte. */
  async function inviteAndJoin(ownerCookie: string, role: string, prefix = "membre") {
    const inviteeEmail = email(prefix);
    await http()
      .post("/organizations/current/invitations")
      .set("Cookie", ownerCookie)
      .send({ email: inviteeEmail, role })
      .expect(201);
    const token = tokenFromLastEmail(t.mailer, inviteeEmail);
    const cookie = await signupAndLogin(t, inviteeEmail);
    await http().post("/invitations/accept").set("Cookie", cookie).send({ token }).expect(201);
    const me = await http().get("/auth/me").set("Cookie", cookie).expect(200);
    return { cookie, userId: me.body.user.id as string, email: inviteeEmail };
  }

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  describe("création", () => {
    it("crée l'organisation, rend le créateur propriétaire et la sélectionne", async () => {
      const cookie = await signupAndLogin(t, email("proprio"));
      const orgId = await createOrg(cookie);
      const current = await http().get("/organizations/current").set("Cookie", cookie).expect(200);
      expect(current.body.organization.id).toBe(orgId);
      expect(current.body.role).toBe("owner");
      expect(current.body.capabilities).toContain("members.manage");
      const logs = await withTenant(t.db.db, orgId, (tx) =>
        tx.select().from(auditLogs).where(eq(auditLogs.action, "organization.create")),
      );
      expect(logs).toHaveLength(1);
    });

    it("refuse le type « particulier » au lancement et valide le SIRET", async () => {
      const cookie = await signupAndLogin(t, email("perso"));
      const individual = await http()
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ type: "individual", name: "Moi" });
      expect(individual.status).toBe(422);
      const badSiret = await http()
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ type: "agency", name: "Agence", siret: "123" });
      expect(badSiret.status).toBe(422);
      await http()
        .post("/organizations")
        .set("Cookie", cookie)
        .send({ type: "agency", name: "Agence", siret: "123 456 789 00012" })
        .expect(201);
    });

    it("exige une organisation active pour les routes d'organisation", async () => {
      const cookie = await signupAndLogin(t, email("sansorg"));
      const res = await http().get("/organizations/current").set("Cookie", cookie);
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("NO_ACTIVE_ORGANIZATION");
    });
  });

  describe("isolation entre organisations", () => {
    it("ne permet pas de basculer vers une organisation dont on n'est pas membre", async () => {
      const alice = await signupAndLogin(t, email("alice"));
      const aliceOrg = await createOrg(alice, "Agence Alice");
      const bob = await signupAndLogin(t, email("bob"));
      await createOrg(bob, "Agence Bob");
      const res = await http()
        .post("/organizations/switch")
        .set("Cookie", bob)
        .send({ organizationId: aliceOrg });
      expect(res.status).toBe(404);
      const current = await http().get("/organizations/current").set("Cookie", bob).expect(200);
      expect(current.body.organization.name).toBe("Agence Bob");
    });

    it("un utilisateur membre de deux organisations bascule de l'une à l'autre", async () => {
      const owner = await signupAndLogin(t, email("multi"));
      const first = await createOrg(owner, "Première");
      const second = await createOrg(owner, "Seconde");
      let current = await http().get("/organizations/current").set("Cookie", owner).expect(200);
      expect(current.body.organization.id).toBe(second);
      await http()
        .post("/organizations/switch")
        .set("Cookie", owner)
        .send({ organizationId: first })
        .expect(204);
      current = await http().get("/organizations/current").set("Cookie", owner).expect(200);
      expect(current.body.organization.id).toBe(first);
      const me = await http().get("/auth/me").set("Cookie", owner).expect(200);
      expect(me.body.memberships).toHaveLength(2);
    });

    it("une organisation ne voit ni les membres ni les invitations d'une autre", async () => {
      const alice = await signupAndLogin(t, email("alice"));
      await createOrg(alice, "Agence Alice");
      await http()
        .post("/organizations/current/invitations")
        .set("Cookie", alice)
        .send({ email: email("secret"), role: "agent" })
        .expect(201);
      const bob = await signupAndLogin(t, email("bob"));
      await createOrg(bob, "Agence Bob");
      const members = await http()
        .get("/organizations/current/members")
        .set("Cookie", bob)
        .expect(200);
      expect(members.body).toHaveLength(1);
      const invites = await http()
        .get("/organizations/current/invitations")
        .set("Cookie", bob)
        .expect(200);
      expect(invites.body).toHaveLength(0);
      const aliceInvites = await http()
        .get("/organizations/current/invitations")
        .set("Cookie", alice)
        .expect(200);
      const revoke = await http()
        .delete(`/organizations/current/invitations/${aliceInvites.body[0].id}`)
        .set("Cookie", bob);
      expect(revoke.status).toBe(404);
    });
  });

  describe("invitations", () => {
    it("un agent invité rejoint l'organisation avec son rôle", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const agent = await inviteAndJoin(owner, "agent");
      const current = await http()
        .get("/organizations/current")
        .set("Cookie", agent.cookie)
        .expect(200);
      expect(current.body.role).toBe("agent");
      expect(current.body.capabilities).not.toContain("pricing.manage");
      const members = await http()
        .get("/organizations/current/members")
        .set("Cookie", owner)
        .expect(200);
      expect(members.body.map((m: { email: string }) => m.email)).toContain(agent.email);
    });

    it("refuse une invitation acceptée par une autre adresse que celle invitée", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const invited = email("invite");
      await http()
        .post("/organizations/current/invitations")
        .set("Cookie", owner)
        .send({ email: invited, role: "manager" })
        .expect(201);
      const token = tokenFromLastEmail(t.mailer, invited);
      const intruder = await signupAndLogin(t, email("intrus"));
      const res = await http().post("/invitations/accept").set("Cookie", intruder).send({ token });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe("INVITATION_EMAIL_MISMATCH");
    });

    it("une invitation ne sert qu'une fois et peut être annulée", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const invited = email("unique");
      const created = await http()
        .post("/organizations/current/invitations")
        .set("Cookie", owner)
        .send({ email: invited, role: "agent" })
        .expect(201);
      const token = tokenFromLastEmail(t.mailer, invited);
      await http()
        .delete(`/organizations/current/invitations/${created.body.id}`)
        .set("Cookie", owner)
        .expect(204);
      const cookie = await signupAndLogin(t, invited);
      const res = await http().post("/invitations/accept").set("Cookie", cookie).send({ token });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe("INVALID_TOKEN");
    });

    it("refuse d'inviter quelqu'un qui est déjà membre", async () => {
      const ownerEmail = email("proprio");
      const owner = await signupAndLogin(t, ownerEmail);
      await createOrg(owner);
      const res = await http()
        .post("/organizations/current/invitations")
        .set("Cookie", owner)
        .send({ email: ownerEmail.toUpperCase(), role: "agent" });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe("ALREADY_MEMBER");
    });
  });

  describe("permissions par rôle", () => {
    it("un agent ne peut ni inviter ni voir la liste des membres", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const agent = await inviteAndJoin(owner, "agent");
      const invite = await http()
        .post("/organizations/current/invitations")
        .set("Cookie", agent.cookie)
        .send({ email: email("x"), role: "agent" });
      expect(invite.status).toBe(403);
      expect(invite.body.code).toBe("FORBIDDEN");
      expect(
        (await http().get("/organizations/current/members").set("Cookie", agent.cookie)).status,
      ).toBe(403);
    });

    it("un gestionnaire voit les membres mais ne peut pas changer les rôles", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const manager = await inviteAndJoin(owner, "manager");
      const agent = await inviteAndJoin(owner, "agent");
      await http().get("/organizations/current/members").set("Cookie", manager.cookie).expect(200);
      const res = await http()
        .patch(`/organizations/current/members/${agent.userId}`)
        .set("Cookie", manager.cookie)
        .send({ role: "owner" });
      expect(res.status).toBe(403);
    });

    it("un membre retiré perd l'accès immédiatement", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const agent = await inviteAndJoin(owner, "agent");
      await http().get("/organizations/current").set("Cookie", agent.cookie).expect(200);
      await http()
        .delete(`/organizations/current/members/${agent.userId}`)
        .set("Cookie", owner)
        .expect(204);
      const res = await http().get("/organizations/current").set("Cookie", agent.cookie);
      expect(res.status).toBe(403);
    });

    it("un changement de rôle prend effet immédiatement", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const agent = await inviteAndJoin(owner, "agent");
      await http()
        .patch(`/organizations/current/members/${agent.userId}`)
        .set("Cookie", owner)
        .send({ role: "manager" })
        .expect(204);
      await http().get("/organizations/current/members").set("Cookie", agent.cookie).expect(200);
    });

    it("l'organisation garde toujours au moins un propriétaire", async () => {
      const owner = await signupAndLogin(t, email("proprio"));
      await createOrg(owner);
      const me = await http().get("/auth/me").set("Cookie", owner).expect(200);
      const ownerId = me.body.user.id;
      const demote = await http()
        .patch(`/organizations/current/members/${ownerId}`)
        .set("Cookie", owner)
        .send({ role: "manager" });
      expect(demote.status).toBe(409);
      expect(demote.body.code).toBe("LAST_OWNER");
      const remove = await http()
        .delete(`/organizations/current/members/${ownerId}`)
        .set("Cookie", owner);
      expect(remove.status).toBe(409);

      const second = await inviteAndJoin(owner, "owner", "coproprio");
      await http()
        .patch(`/organizations/current/members/${ownerId}`)
        .set("Cookie", second.cookie)
        .send({ role: "manager" })
        .expect(204);
    });
  });
});
