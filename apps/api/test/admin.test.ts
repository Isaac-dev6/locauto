import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { grantPlatformAdmin, revokePlatformAdmin } from "@locauto/db";
import { createTestApp, resetTestDatabase, signupAndLogin, type TestContext } from "./helpers.js";

describe("administration de la plateforme", () => {
  let t: TestContext;
  const http = () => request(t.app.getHttpServer());
  let admin: string;
  let owner: string;
  let orgId: string;
  let otherOrgId: string;

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
    admin = await signupAndLogin(t, "equipe@locauto.fr", "Isaac");
    await grantPlatformAdmin(t.db.db, "Equipe@Locauto.fr");

    owner = await signupAndLogin(t, "proprio@admin.fr");
    orgId = (
      await http()
        .post("/organizations")
        .set("Cookie", owner)
        .send({ type: "agency", name: "Agence Soleil" })
        .expect(201)
    ).body.id as string;
    const vehicleId = (
      await http()
        .post("/fleet/vehicles")
        .set("Cookie", owner)
        .send({ registration: "AB123CD", make: "Peugeot", model: "208" })
        .expect(201)
    ).body.id as string;
    const customerId = (
      await http()
        .post("/customers")
        .set("Cookie", owner)
        .send({ firstName: "Secret", lastName: "Confidentiel", email: "secret@client.fr" })
        .expect(201)
    ).body.id as string;
    const start = new Date(Date.now() + 86_400_000);
    await http()
      .post("/bookings")
      .set("Cookie", owner)
      .send({
        vehicleId,
        customerId,
        startsAt: start.toISOString(),
        endsAt: new Date(start.getTime() + 86_400_000).toISOString(),
        rentalPriceCents: 4500,
      })
      .expect(201);

    const other = await signupAndLogin(t, "autre@admin.fr");
    otherOrgId = (
      await http()
        .post("/organizations")
        .set("Cookie", other)
        .send({ type: "agency", name: "Garage Lune" })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await t.close();
  });

  it("refuse l'administration à un compte qui n'est pas de l'équipe Locauto", async () => {
    await http().get("/admin/overview").expect(401);
    const res = await http().get("/admin/organizations").set("Cookie", owner).expect(403);
    expect(res.body.code).toBe("FORBIDDEN");
    await http()
      .post(`/admin/organizations/${otherOrgId}/suspend`)
      .set("Cookie", owner)
      .send({ reason: "test" })
      .expect(403);
  });

  it("signale l'accès admin dans le profil", async () => {
    expect(
      (await http().get("/auth/me").set("Cookie", admin).expect(200)).body.isPlatformAdmin,
    ).toBe(true);
    expect(
      (await http().get("/auth/me").set("Cookie", owner).expect(200)).body.isPlatformAdmin,
    ).toBe(false);
  });

  it("donne une vue d'ensemble et l'activité de chaque agence, sans données clients", async () => {
    const overview = await http().get("/admin/overview").set("Cookie", admin).expect(200);
    expect(overview.body).toMatchObject({ organizationCount: 2, suspendedCount: 0, userCount: 3 });

    const list = await http().get("/admin/organizations").set("Cookie", admin).expect(200);
    expect(list.body.organizations).toHaveLength(2);
    const soleil = list.body.organizations.find((o: { id: string }) => o.id === orgId);
    expect(soleil).toMatchObject({
      name: "Agence Soleil",
      memberCount: 1,
      ownerEmail: "proprio@admin.fr",
      activity: { vehicleCount: 1, customerCount: 1, bookingCount: 1, bookingsLast30Days: 1 },
    });

    const detail = await http()
      .get(`/admin/organizations/${orgId}`)
      .set("Cookie", admin)
      .expect(200);
    expect(detail.body.members).toEqual([
      expect.objectContaining({ email: "proprio@admin.fr", role: "owner" }),
    ]);
    // Aucune donnée personnelle des clients de l'agence ne sort de l'administration.
    const all = JSON.stringify([list.body, detail.body]);
    expect(all).not.toContain("Confidentiel");
    expect(all).not.toContain("secret@client.fr");
  });

  it("filtre par nom", async () => {
    const res = await http().get("/admin/organizations?q=lune").set("Cookie", admin).expect(200);
    expect(res.body.organizations.map((o: { name: string }) => o.name)).toEqual(["Garage Lune"]);
    await http()
      .get(`/admin/organizations/00000000-0000-4000-8000-000000000000`)
      .set("Cookie", admin)
      .expect(404);
  });

  it("suspend une agence : ses membres perdent l'accès, puis le retrouvent à la réactivation", async () => {
    const invalid = await http()
      .post(`/admin/organizations/${orgId}/suspend`)
      .set("Cookie", admin)
      .send({ reason: "" })
      .expect(422);
    expect(invalid.body.details[0].field).toBe("reason");

    await http()
      .post(`/admin/organizations/${orgId}/suspend`)
      .set("Cookie", admin)
      .send({ reason: "Impayé d'abonnement" })
      .expect(200);
    await http()
      .post(`/admin/organizations/${orgId}/suspend`)
      .set("Cookie", admin)
      .send({ reason: "Encore" })
      .expect(409);

    const blocked = await http().get("/fleet/vehicles").set("Cookie", owner).expect(403);
    expect(blocked.body.code).toBe("ORGANIZATION_SUSPENDED");
    await http().get("/organizations/current").set("Cookie", owner).expect(403);
    const me = await http().get("/auth/me").set("Cookie", owner).expect(200);
    expect(me.body.memberships[0]).toMatchObject({ organizationId: orgId, suspended: true });
    // L'autre agence n'est pas touchée.
    const detailOther = await http()
      .get(`/admin/organizations/${otherOrgId}`)
      .set("Cookie", admin)
      .expect(200);
    expect(detailOther.body.organization.suspendedAt).toBeNull();

    const detail = await http()
      .get(`/admin/organizations/${orgId}`)
      .set("Cookie", admin)
      .expect(200);
    expect(detail.body.organization.suspensionReason).toBe("Impayé d'abonnement");
    expect(detail.body.history[0]).toMatchObject({
      action: "organization.suspended",
      reason: "Impayé d'abonnement",
      actorEmail: "equipe@locauto.fr",
    });
    const suspendedList = await http()
      .get("/admin/organizations?status=suspended")
      .set("Cookie", admin)
      .expect(200);
    expect(suspendedList.body.organizations.map((o: { id: string }) => o.id)).toEqual([orgId]);

    await http().post(`/admin/organizations/${orgId}/reactivate`).set("Cookie", admin).expect(200);
    await http().post(`/admin/organizations/${orgId}/reactivate`).set("Cookie", admin).expect(409);
    await http().get("/fleet/vehicles").set("Cookie", owner).expect(200);
    // Le motif interne n'est jamais renvoyé à l'agence.
    const current = await http().get("/organizations/current").set("Cookie", owner).expect(200);
    expect(current.body.organization).not.toHaveProperty("suspensionReason");
  });

  it("retire l'accès dès que l'administrateur est révoqué", async () => {
    expect(await revokePlatformAdmin(t.db.db, "equipe@locauto.fr")).toBe(true);
    await http().get("/admin/overview").set("Cookie", admin).expect(403);
    await grantPlatformAdmin(t.db.db, "equipe@locauto.fr");
  });

  it("refuse de nommer administrateur un compte inconnu ou non confirmé", async () => {
    await expect(grantPlatformAdmin(t.db.db, "inconnu@locauto.fr")).rejects.toThrow(/aucun compte/);
    await http()
      .post("/auth/signup")
      .send({
        email: "pasconfirme@locauto.fr",
        password: "un-mot-de-passe-solide",
        firstName: "A",
        lastName: "B",
      })
      .expect(202);
    await expect(grantPlatformAdmin(t.db.db, "pasconfirme@locauto.fr")).rejects.toThrow(/confirmé/);
  });
});
