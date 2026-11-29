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

describe("clients", () => {
  let t: TestContext;
  let n = 0;
  const http = () => request(t.app.getHttpServer());
  const email = (p: string) => `${p}${++n}@clients.fr`;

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

  const lea = {
    firstName: "Léa",
    lastName: "Durand",
    email: "Lea.Durand@Exemple.fr",
    phone: "06 12 34 56 78",
    birthDate: "1990-04-12",
    city: "Lyon",
    licenseNumber: "12AB34567",
    licenseIssuedOn: "2009-06-01",
    licenseCountry: "fr",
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

  it("crée un client et normalise e-mail, téléphone et pays", async () => {
    const res = await http().post("/customers").set("Cookie", ownerA).send(lea);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      firstName: "Léa",
      email: "lea.durand@exemple.fr",
      phone: "0612345678",
      birthDate: "1990-04-12",
      country: "FR",
      licenseCountry: "FR",
      archivedAt: null,
      organizationId: orgA,
    });
  });

  it("le journal d'audit ne contient aucune donnée personnelle", async () => {
    const [created] = (await http().get("/customers").set("Cookie", ownerA)).body;
    await http()
      .patch(`/customers/${created.id}`)
      .set("Cookie", ownerA)
      .send({ city: "Paris" })
      .expect(200);
    const logs = await withTenant(t.db.db, orgA, (tx) =>
      tx.select().from(auditLogs).where(eq(auditLogs.entityType, "customer")),
    );
    expect(logs.map((l) => l.action).sort()).toEqual(["customer.create", "customer.update"]);
    const serialized = JSON.stringify(logs.map((l) => [l.before, l.after]));
    expect(serialized).not.toMatch(/Durand|lea|0612|Paris|Lyon/i);
    expect(logs.find((l) => l.action === "customer.update")!.after).toEqual({ fields: ["city"] });
  });

  it("valide les champs avec des messages en français", async () => {
    const res = await http().post("/customers").set("Cookie", ownerA).send({
      firstName: "",
      lastName: "X",
      email: "pas-un-email",
      phone: "12",
      birthDate: "2999-01-01",
      country: "France",
    });
    expect(res.status).toBe(422);
    const fields = Object.fromEntries(
      (res.body.details as Array<{ field: string; message: string }>).map((d) => [
        d.field,
        d.message,
      ]),
    );
    expect(fields.firstName).toBe("Indiquez le prénom.");
    expect(fields.email).toBe("Adresse e-mail invalide.");
    expect(fields.phone).toBe("Numéro de téléphone invalide.");
    expect(fields.birthDate).toBe("Date de naissance invalide.");
    expect(fields.country).toMatch(/deux lettres/);
  });

  it("recherche par nom, prénom + nom, e-mail, téléphone ou entreprise", async () => {
    await http()
      .post("/customers")
      .set("Cookie", ownerA)
      .send({
        firstName: "Karim",
        lastName: "Benali",
        companyName: "Transports Rhône",
        phone: "+33 7 88 99 00 11",
      })
      .expect(201);
    const search = async (q: string) =>
      (await http().get("/customers").query({ q }).set("Cookie", ownerA).expect(200)).body.map(
        (c: { lastName: string }) => c.lastName,
      );
    expect(await search("dur")).toEqual(["Durand"]);
    expect(await search("léa durand")).toEqual(["Durand"]);
    expect(await search("exemple.fr")).toEqual(["Durand"]);
    expect(await search("06 12 34")).toEqual(["Durand"]);
    expect(await search("rhône")).toEqual(["Benali"]);
    expect(await search("%")).toEqual([]);
    expect(await search("")).toEqual(["Benali", "Durand"]);
  });

  it("isolation : une agence ne voit ni ne modifie les clients d'une autre", async () => {
    const [customer] = (await http().get("/customers").set("Cookie", ownerA)).body;
    expect((await http().get("/customers").set("Cookie", ownerB).expect(200)).body).toHaveLength(0);
    await http().get(`/customers/${customer.id}`).set("Cookie", ownerB).expect(404);
    await http()
      .patch(`/customers/${customer.id}`)
      .set("Cookie", ownerB)
      .send({ city: "X" })
      .expect(404);
    await http().delete(`/customers/${customer.id}`).set("Cookie", ownerB).expect(404);
    await http().get(`/customers/${customer.id}`).set("Cookie", ownerA).expect(200);
  });

  it("archive puis restaure un client", async () => {
    const [customer] = (await http().get("/customers").set("Cookie", ownerA)).body;
    const archived = await http()
      .post(`/customers/${customer.id}/archive`)
      .set("Cookie", ownerA)
      .expect(200);
    expect(archived.body.archivedAt).not.toBeNull();
    const active = (await http().get("/customers").set("Cookie", ownerA)).body;
    expect(active.map((c: { id: string }) => c.id)).not.toContain(customer.id);
    const old = (await http().get("/customers?status=archived").set("Cookie", ownerA)).body;
    expect(old.map((c: { id: string }) => c.id)).toEqual([customer.id]);
    const restored = await http()
      .post(`/customers/${customer.id}/restore`)
      .set("Cookie", ownerA)
      .expect(200);
    expect(restored.body.archivedAt).toBeNull();
  });

  it("efface définitivement un client (droit à l'effacement)", async () => {
    const created = await http()
      .post("/customers")
      .set("Cookie", ownerA)
      .send({ firstName: "À", lastName: "Effacer" })
      .expect(201);
    const removed = await http().delete(`/customers/${created.body.id}`).set("Cookie", ownerA);
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ outcome: "deleted" });
    await http().get(`/customers/${created.body.id}`).set("Cookie", ownerA).expect(404);
  });

  it("droits : l'agent gère les clients, le comptable n'y a pas accès", async () => {
    const agent = await member(ownerA, "agent");
    await http().get("/customers").set("Cookie", agent).expect(200);
    await http()
      .post("/customers")
      .set("Cookie", agent)
      .send({ firstName: "Paul", lastName: "Martin" })
      .expect(201);
    const accountant = await member(ownerA, "accountant");
    await http().get("/customers").set("Cookie", accountant).expect(403);
    await http()
      .post("/customers")
      .set("Cookie", accountant)
      .send({ firstName: "X", lastName: "Y" })
      .expect(403);
  });
});
