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

describe("flotte", () => {
  let t: TestContext;
  let n = 0;
  const http = () => request(t.app.getHttpServer());
  const email = (p: string) => `${p}${++n}@flotte.fr`;

  let ownerA: string;
  let orgA: string;
  let ownerB: string;

  async function createOrg(cookie: string, name: string) {
    const res = await http()
      .post("/organizations")
      .set("Cookie", cookie)
      .send({ type: "agency", name });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function member(ownerCookie: string, role: string) {
    const address = email(role);
    await http()
      .post("/organizations/current/invitations")
      .set("Cookie", ownerCookie)
      .send({ email: address, role })
      .expect(201);
    const token = tokenFromLastEmail(t.mailer, address);
    const cookie = await signupAndLogin(t, address);
    await http().post("/invitations/accept").set("Cookie", cookie).send({ token }).expect(201);
    return cookie;
  }

  const clio = {
    registration: "ab-123 cd",
    make: "Renault",
    model: "Clio",
    category: "city",
    fuel: "petrol",
    transmission: "manual",
    seats: 5,
    year: 2023,
    mileageKm: 18_500,
  };

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
    ownerA = await signupAndLogin(t, email("proprio-a"));
    orgA = await createOrg(ownerA, "Agence A");
    ownerB = await signupAndLogin(t, email("proprio-b"));
    await createOrg(ownerB, "Agence B");
  });

  afterAll(async () => {
    await t.close();
  });

  it("ajoute un véhicule, normalise l'immatriculation et l'inscrit au journal d'audit", async () => {
    const res = await http().post("/fleet/vehicles").set("Cookie", ownerA).send(clio);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      registration: "AB123CD",
      make: "Renault",
      category: "city",
      mileageKm: 18500,
      retiredAt: null,
      organizationId: orgA,
    });
    const logs = await withTenant(t.db.db, orgA, (tx) =>
      tx.select().from(auditLogs).where(eq(auditLogs.action, "vehicle.create")),
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]!.entityId).toBe(res.body.id);
  });

  it("applique des valeurs par défaut raisonnables", async () => {
    const res = await http()
      .post("/fleet/vehicles")
      .set("Cookie", ownerA)
      .send({ registration: "GH-456-JK", make: "Peugeot", model: "308" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      category: "compact",
      fuel: "petrol",
      transmission: "manual",
      seats: 5,
      year: null,
    });
  });

  it("refuse une immatriculation déjà présente dans la flotte (même écrite autrement)", async () => {
    const res = await http()
      .post("/fleet/vehicles")
      .set("Cookie", ownerA)
      .send({ ...clio, registration: "AB 123 CD" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("REGISTRATION_TAKEN");
    expect(res.body.details[0].field).toBe("registration");
  });

  it("une autre agence peut avoir la même immatriculation dans sa propre flotte", async () => {
    const res = await http().post("/fleet/vehicles").set("Cookie", ownerB).send(clio);
    expect(res.status).toBe(201);
  });

  it("valide les champs, avec des messages en français", async () => {
    const res = await http()
      .post("/fleet/vehicles")
      .set("Cookie", ownerA)
      .send({ registration: "AB-12#", make: "", model: "X", seats: 12, vin: "TROPCOURT" });
    expect(res.status).toBe(422);
    const fields = Object.fromEntries(
      (res.body.details as Array<{ field: string; message: string }>).map((d) => [
        d.field,
        d.message,
      ]),
    );
    expect(fields.registration).toMatch(/Immatriculation invalide/);
    expect(fields.make).toBe("Indiquez la marque.");
    expect(fields.seats).toBe("Entre 1 et 9 places.");
    expect(fields.vin).toMatch(/17 caractères/);
  });

  it("isolation : une agence ne voit ni ne modifie les véhicules d'une autre", async () => {
    const listA = await http().get("/fleet/vehicles").set("Cookie", ownerA).expect(200);
    const listB = await http().get("/fleet/vehicles").set("Cookie", ownerB).expect(200);
    expect(listA.body).toHaveLength(2);
    expect(listB.body).toHaveLength(1);
    const idA = listA.body[0].id as string;

    await http().get(`/fleet/vehicles/${idA}`).set("Cookie", ownerB).expect(404);
    await http()
      .patch(`/fleet/vehicles/${idA}`)
      .set("Cookie", ownerB)
      .send({ mileageKm: 1 })
      .expect(404);
    await http().post(`/fleet/vehicles/${idA}/retire`).set("Cookie", ownerB).expect(404);

    const unchanged = await http().get(`/fleet/vehicles/${idA}`).set("Cookie", ownerA).expect(200);
    expect(unchanged.body.retiredAt).toBeNull();
  });

  it("modifie un véhicule et garde l'avant/après dans le journal", async () => {
    const [vehicle] = (await http().get("/fleet/vehicles").set("Cookie", ownerA)).body;
    const res = await http()
      .patch(`/fleet/vehicles/${vehicle.id}`)
      .set("Cookie", ownerA)
      .send({ mileageKm: 21_000, color: "Gris", notes: "" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ mileageKm: 21000, color: "Gris", notes: null });

    const [log] = await withTenant(t.db.db, orgA, (tx) =>
      tx.select().from(auditLogs).where(eq(auditLogs.action, "vehicle.update")),
    );
    expect((log!.before as { mileageKm: number }).mileageKm).toBe(vehicle.mileageKm);
    expect((log!.after as { mileageKm: number }).mileageKm).toBe(21000);
  });

  it("retire un véhicule de la flotte puis l'y remet, sans le supprimer", async () => {
    const [vehicle] = (await http().get("/fleet/vehicles").set("Cookie", ownerA)).body;
    const retired = await http().post(`/fleet/vehicles/${vehicle.id}/retire`).set("Cookie", ownerA);
    expect(retired.status).toBe(200);
    expect(retired.body.retiredAt).not.toBeNull();

    const active = await http().get("/fleet/vehicles").set("Cookie", ownerA).expect(200);
    expect(active.body.map((v: { id: string }) => v.id)).not.toContain(vehicle.id);
    const old = await http()
      .get("/fleet/vehicles?status=retired")
      .set("Cookie", ownerA)
      .expect(200);
    expect(old.body.map((v: { id: string }) => v.id)).toEqual([vehicle.id]);
    const all = await http().get("/fleet/vehicles?status=all").set("Cookie", ownerA).expect(200);
    expect(all.body).toHaveLength(2);

    const back = await http().post(`/fleet/vehicles/${vehicle.id}/reinstate`).set("Cookie", ownerA);
    expect(back.status).toBe(200);
    expect(back.body.retiredAt).toBeNull();
  });

  it("droits : un agent consulte la flotte mais ne la modifie pas ; un comptable ne la voit pas", async () => {
    const agent = await member(ownerA, "agent");
    const list = await http().get("/fleet/vehicles").set("Cookie", agent).expect(200);
    expect(list.body.length).toBeGreaterThan(0);
    const create = await http()
      .post("/fleet/vehicles")
      .set("Cookie", agent)
      .send({ ...clio, registration: "ZZ999ZZ" });
    expect(create.status).toBe(403);
    await http().post(`/fleet/vehicles/${list.body[0].id}/retire`).set("Cookie", agent).expect(403);

    const manager = await member(ownerA, "manager");
    await http()
      .post("/fleet/vehicles")
      .set("Cookie", manager)
      .send({ ...clio, registration: "MN-001-GR" })
      .expect(201);

    const accountant = await member(ownerA, "accountant");
    await http().get("/fleet/vehicles").set("Cookie", accountant).expect(403);
  });

  it("refuse l'accès sans session", async () => {
    await http().get("/fleet/vehicles").expect(401);
  });
});
