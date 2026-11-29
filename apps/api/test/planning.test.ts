import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { createTestApp, resetTestDatabase, signupAndLogin, type TestContext } from "./helpers.js";

const day = (n: number, hour = 9) => {
  const d = new Date();
  d.setUTCHours(hour, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString();
};

describe("planning", () => {
  let t: TestContext;
  const http = () => request(t.app.getHttpServer());
  let owner: string;
  let other: string;
  let clio: string;
  let captur: string;
  let reference: string;

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
    owner = await signupAndLogin(t, "proprio@planning.fr");
    await http()
      .post("/organizations")
      .set("Cookie", owner)
      .send({ type: "agency", name: "Agence A" })
      .expect(201);
    other = await signupAndLogin(t, "autre@planning.fr");
    await http()
      .post("/organizations")
      .set("Cookie", other)
      .send({ type: "agency", name: "Agence B" })
      .expect(201);
    const v = async (registration: string, model: string) =>
      (
        await http()
          .post("/fleet/vehicles")
          .set("Cookie", owner)
          .send({ registration, make: "Renault", model })
          .expect(201)
      ).body.id as string;
    clio = await v("AA100AA", "Clio");
    captur = await v("AA200AA", "Captur");
    const customer = (
      await http()
        .post("/customers")
        .set("Cookie", owner)
        .send({ firstName: "Léa", lastName: "Durand" })
        .expect(201)
    ).body.id as string;
    const booking = await http()
      .post("/bookings")
      .set("Cookie", owner)
      .send({
        vehicleId: clio,
        customerId: customer,
        startsAt: day(2),
        endsAt: day(4),
        rentalPriceCents: 9000,
      })
      .expect(201);
    reference = booking.body.reference;
    // Hors période : ne doit pas apparaître.
    await http()
      .post("/bookings")
      .set("Cookie", owner)
      .send({
        vehicleId: clio,
        customerId: customer,
        startsAt: day(30),
        endsAt: day(31),
        rentalPriceCents: 9000,
      })
      .expect(201);
    // Annulée : ne doit pas apparaître.
    const cancelled = await http()
      .post("/bookings")
      .set("Cookie", owner)
      .send({
        vehicleId: captur,
        customerId: customer,
        startsAt: day(1),
        endsAt: day(2),
        rentalPriceCents: 9000,
      })
      .expect(201);
    await http()
      .post(`/bookings/${cancelled.body.id}/cancel`)
      .set("Cookie", owner)
      .send({})
      .expect(200);
    await http()
      .post("/availability/blocks")
      .set("Cookie", owner)
      .send({
        vehicleId: captur,
        kind: "maintenance",
        startsAt: day(5),
        endsAt: day(6),
        note: "Pneus",
      })
      .expect(201);
  });

  afterAll(async () => {
    await t.close();
  });

  it("renvoie les véhicules en service et leurs occupations sur la période", async () => {
    const res = await http()
      .get("/bookings/planning")
      .query({ from: day(0, 0), to: day(7, 0) })
      .set("Cookie", owner)
      .expect(200);
    expect(res.body.vehicles.map((v: { model: string }) => v.model)).toEqual(["Captur", "Clio"]);
    expect(res.body.blocks).toHaveLength(2);
    expect(res.body.blocks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          vehicleId: clio,
          kind: "booking",
          startsAt: day(2),
          endsAt: day(4),
          booking: expect.objectContaining({
            reference,
            customerName: "Léa Durand",
            handoverMode: "agency",
          }),
        }),
        expect.objectContaining({
          vehicleId: captur,
          kind: "maintenance",
          note: "Pneus",
          booking: null,
        }),
      ]),
    );
  });

  it("une occupation qui déborde de la période est incluse", async () => {
    const res = await http()
      .get("/bookings/planning")
      .query({ from: day(3, 0), to: day(3, 12) })
      .set("Cookie", owner)
      .expect(200);
    expect(res.body.blocks.map((b: { kind: string }) => b.kind)).toEqual(["booking"]);
  });

  it("refuse une période inversée ou de plus de 62 jours", async () => {
    await http()
      .get("/bookings/planning")
      .query({ from: day(7), to: day(0) })
      .set("Cookie", owner)
      .expect(422);
    await http()
      .get("/bookings/planning")
      .query({ from: day(0), to: day(70) })
      .set("Cookie", owner)
      .expect(422);
  });

  it("une autre agence ne voit rien du planning de A", async () => {
    const res = await http()
      .get("/bookings/planning")
      .query({ from: day(0, 0), to: day(7, 0) })
      .set("Cookie", other)
      .expect(200);
    expect(res.body).toEqual({ vehicles: [], blocks: [] });
  });
});
