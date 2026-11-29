import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import {
  createTestApp,
  resetTestDatabase,
  signupAndLogin,
  tokenFromLastEmail,
  type TestContext,
} from "./helpers.js";

/** Minuit UTC à J+n, plus h heures. */
const at = (n: number, h = 0) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return new Date(d.getTime() + h * 3_600_000).toISOString();
};

describe("tableau de bord", () => {
  let t: TestContext;
  const http = () => request(t.app.getHttpServer());
  let owner: string;
  let other: string;
  let departure: string;
  let ret: string;

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
    owner = await signupAndLogin(t, "proprio@tdb.fr");
    await http()
      .post("/organizations")
      .set("Cookie", owner)
      .send({ type: "agency", name: "Agence A" })
      .expect(201);
    other = await signupAndLogin(t, "autre@tdb.fr");
    await http()
      .post("/organizations")
      .set("Cookie", other)
      .send({ type: "agency", name: "Agence B" })
      .expect(201);
    const vehicle = async (registration: string) =>
      (
        await http()
          .post("/fleet/vehicles")
          .set("Cookie", owner)
          .send({ registration, make: "Renault", model: "Clio" })
          .expect(201)
      ).body.id as string;
    const v1 = await vehicle("AA100AA");
    const v2 = await vehicle("AA200AA");
    const customer = (
      await http()
        .post("/customers")
        .set("Cookie", owner)
        .send({ firstName: "Léa", lastName: "Durand" })
        .expect(201)
    ).body.id as string;
    const book = async (vehicleId: string, startsAt: string, endsAt: string, price: number) =>
      (
        await http()
          .post("/bookings")
          .set("Cookie", owner)
          .send({ vehicleId, customerId: customer, startsAt, endsAt, rentalPriceCents: price })
          .expect(201)
      ).body.reference as string;
    // En cours : partie hier, rentre demain.
    await book(v1, at(-1, 10), at(1, 10), 10000);
    // Départ demain (dans la journée testée), retour après-demain.
    departure = await book(v2, at(1, 9), at(2, 9), 5000);
    // Retour demain à 18 h.
    ret = await book(v1, at(1, 12), at(1, 18), 2500);
    // Annulée : ne compte nulle part.
    const cancelled = await http()
      .post("/bookings")
      .set("Cookie", owner)
      .send({
        vehicleId: v2,
        customerId: customer,
        startsAt: at(5),
        endsAt: at(6),
        rentalPriceCents: 99900,
      })
      .expect(201);
    await http()
      .post(`/bookings/${cancelled.body.id}/cancel`)
      .set("Cookie", owner)
      .send({})
      .expect(200);
  });

  afterAll(async () => {
    await t.close();
  });

  it("la journée : départs, retours, véhicules en location", async () => {
    const res = await http()
      .get("/dashboard/today")
      .query({ from: at(1), to: at(2) })
      .set("Cookie", owner)
      .expect(200);
    expect(res.body.departures.map((b: { reference: string }) => b.reference)).toEqual(
      expect.arrayContaining([departure, ret]),
    );
    expect(res.body.returns.map((b: { reference: string }) => b.reference)).toHaveLength(2);
    expect(res.body.returns.map((b: { reference: string }) => b.reference)).toContain(ret);
    expect(res.body.onRentCount).toBe(1);
    expect(res.body.fleetSize).toBe(2);
  });

  it("indicateurs : montant réservé et taux d'occupation, annulations exclues", async () => {
    // Période de 10 jours à partir d'aujourd'hui : 2 véhicules × 240 h = 480 h.
    const res = await http()
      .get("/dashboard/stats")
      .query({ from: at(0), to: at(10) })
      .set("Cookie", owner)
      .expect(200);
    // Départs dans la période : les deux réservations de demain (5 000 + 2 500).
    expect(res.body).toMatchObject({ bookingCount: 2, revenueCents: 7500, fleetSize: 2 });
    // Heures occupées dans la période : 34 h (en cours, depuis minuit) + 24 h + 6 h = 64 h.
    expect(res.body.occupancyRate).toBeCloseTo(64 / 480, 5);
  });

  it("droits : l'agent voit la journée mais pas les indicateurs", async () => {
    await http()
      .post("/organizations/current/invitations")
      .set("Cookie", owner)
      .send({ email: "agent@tdb.fr", role: "agent" })
      .expect(201);
    const token = tokenFromLastEmail(t.mailer, "agent@tdb.fr");
    const agent = await signupAndLogin(t, "agent@tdb.fr");
    await http().post("/invitations/accept").set("Cookie", agent).send({ token }).expect(201);
    await http()
      .get("/dashboard/today")
      .query({ from: at(0), to: at(1) })
      .set("Cookie", agent)
      .expect(200);
    await http()
      .get("/dashboard/stats")
      .query({ from: at(0), to: at(10) })
      .set("Cookie", agent)
      .expect(403);
  });

  it("une autre agence ne voit rien", async () => {
    const res = await http()
      .get("/dashboard/stats")
      .query({ from: at(0), to: at(10) })
      .set("Cookie", other)
      .expect(200);
    expect(res.body).toEqual({
      bookingCount: 0,
      revenueCents: 0,
      fleetSize: 0,
      occupancyRate: null,
    });
  });
});
