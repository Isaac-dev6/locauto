import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { generateReference } from "../src/bookings/bookings.service.js";
import {
  createTestApp,
  resetTestDatabase,
  signupAndLogin,
  tokenFromLastEmail,
  type TestContext,
} from "./helpers.js";

/** Instant ISO à J+n jours, à l'heure donnée (UTC). */
const day = (n: number, hour = 9) => {
  const d = new Date();
  d.setUTCHours(hour, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString();
};

describe("réservations et disponibilités", () => {
  let t: TestContext;
  let n = 0;
  const http = () => request(t.app.getHttpServer());
  const email = (p: string) => `${p}${++n}@resa.fr`;

  let ownerA: string;
  let ownerB: string;
  let clio: string;
  let polo: string;
  let lea: string;
  let customerB: string;

  async function createOrg(cookie: string, name: string) {
    const res = await http()
      .post("/organizations")
      .set("Cookie", cookie)
      .send({ type: "agency", name });
    expect(res.status).toBe(201);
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

  async function vehicle(cookie: string, registration: string, model: string) {
    const res = await http()
      .post("/fleet/vehicles")
      .set("Cookie", cookie)
      .send({ registration, make: "Renault", model });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  async function customer(cookie: string, firstName: string) {
    const res = await http()
      .post("/customers")
      .set("Cookie", cookie)
      .send({
        firstName,
        lastName: "Martin",
        email: `${firstName
          .normalize("NFD")
          .replace(/[^a-zA-Z]/g, "")
          .toLowerCase()}@exemple.fr`,
      });
    expect(res.status).toBe(201);
    return res.body.id as string;
  }

  const book = (cookie: string, body: Record<string, unknown>) =>
    http().post("/bookings").set("Cookie", cookie).send(body);

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
    ownerA = await signupAndLogin(t, email("proprio-a"));
    await createOrg(ownerA, "Agence A");
    ownerB = await signupAndLogin(t, email("proprio-b"));
    await createOrg(ownerB, "Agence B");
    clio = await vehicle(ownerA, "AA-100-AA", "Clio");
    polo = await vehicle(ownerA, "AA-200-AA", "Captur");
    lea = await customer(ownerA, "Léa");
    customerB = await customer(ownerB, "Hugo");
  });

  afterAll(async () => {
    await t.close();
  });

  it("génère des codes lisibles, au format XXXX-XXXX", () => {
    const codes = new Set(Array.from({ length: 1000 }, generateReference));
    expect(codes.size).toBe(1000);
    for (const code of codes)
      expect(code).toMatch(/^[ACDEFGHJKMNPQRTUVWXY34679]{4}-[ACDEFGHJKMNPQRTUVWXY34679]{4}$/);
  });

  it("crée une réservation en agence, avec son code, et occupe le véhicule", async () => {
    const res = await book(ownerA, {
      vehicleId: clio,
      customerId: lea,
      startsAt: day(10),
      endsAt: day(13),
      rentalPriceCents: 18000,
      notes: "Siège bébé",
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      status: "confirmed",
      handoverMode: "agency",
      rentalPriceCents: 18000,
      deliveryFeeCents: 0,
      totalCents: 18000,
      deliveryAddress: null,
      vehicle: { id: clio, registration: "AA100AA", model: "Clio" },
      customer: { id: lea, firstName: "Léa", lastName: "Martin" },
    });
    expect(res.body.reference).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);

    const blocks = await http()
      .get(`/availability/blocks?vehicleId=${clio}`)
      .set("Cookie", ownerA)
      .expect(200);
    expect(blocks.body).toEqual([
      expect.objectContaining({ kind: "booking", bookingReference: res.body.reference }),
    ]);
  });

  it("refuse une réservation qui chevauche, en nommant la réservation en conflit", async () => {
    const first = await book(ownerA, {
      vehicleId: clio,
      customerId: lea,
      startsAt: day(20),
      endsAt: day(22),
      rentalPriceCents: 9000,
    }).expect(201);
    const res = await book(ownerA, {
      vehicleId: clio,
      customerId: lea,
      startsAt: day(21),
      endsAt: day(24),
      rentalPriceCents: 9000,
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("VEHICLE_UNAVAILABLE");
    expect(res.body.message).toContain(first.body.reference);
    // Retour et départ à la même heure : accepté.
    await book(ownerA, {
      vehicleId: clio,
      customerId: lea,
      startsAt: day(22),
      endsAt: day(23),
      rentalPriceCents: 4500,
    }).expect(201);
  });

  it("liste les véhicules libres sur une période", async () => {
    const res = await http()
      .get(`/bookings/available-vehicles`)
      .query({ startsAt: day(11), endsAt: day(12) })
      .set("Cookie", ownerA)
      .expect(200);
    expect(res.body.map((v: { id: string }) => v.id)).toEqual([polo]);
  });

  it("valide les champs : dates, montants, client archivé", async () => {
    const res = await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(5),
      endsAt: day(4),
      rentalPriceCents: 5000,
    });
    expect(res.status).toBe(422);
    expect(res.body.details).toEqual([
      { field: "endsAt", message: "Le retour doit être après le départ." },
    ]);
    const cents = await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(5),
      endsAt: day(6),
      rentalPriceCents: 12.5,
    });
    expect(cents.status).toBe(422);
    expect(cents.body.details[0].field).toBe("rentalPriceCents");

    const archived = await customer(ownerA, "Paul");
    await http().post(`/customers/${archived}/archive`).set("Cookie", ownerA).expect(200);
    const refused = await book(ownerA, {
      vehicleId: polo,
      customerId: archived,
      startsAt: day(5),
      endsAt: day(6),
      rentalPriceCents: 5000,
    });
    expect(refused.status).toBe(422);
    expect(refused.body.details[0].field).toBe("customerId");
  });

  it("modes de remise : seuls ceux proposés par l'agence sont acceptés", async () => {
    const delivery = {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(30),
      endsAt: day(32),
      rentalPriceCents: 10000,
      handoverMode: "delivery",
      deliveryAddress: "12 rue des Lilas, 69003 Lyon",
    };
    const refused = await book(ownerA, delivery);
    expect(refused.status).toBe(422);
    expect(refused.body.details[0].field).toBe("handoverMode");

    const settings = await http().get("/bookings/settings").set("Cookie", ownerA).expect(200);
    expect(settings.body).toMatchObject({ handoverAgency: true, handoverDelivery: false });

    await http()
      .put("/bookings/settings")
      .set("Cookie", ownerA)
      .send({
        handoverAgency: true,
        handoverDelivery: true,
        handoverSelfService: true,
        deliveryFeeCents: 2500,
      })
      .expect(200);

    const res = await book(ownerA, delivery);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      handoverMode: "delivery",
      deliveryAddress: "12 rue des Lilas, 69003 Lyon",
      deliveryFeeCents: 2500,
      totalCents: 12500,
    });

    const noAddress = await book(ownerA, {
      ...delivery,
      startsAt: day(40),
      endsAt: day(41),
      deliveryAddress: "",
    });
    expect(noAddress.status).toBe(422);
    expect(noAddress.body.details[0].field).toBe("deliveryAddress");

    const custom = await book(ownerA, {
      ...delivery,
      startsAt: day(42),
      endsAt: day(43),
      deliveryFeeCents: 0,
    });
    expect(custom.body.deliveryFeeCents).toBe(0);

    const selfService = await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(44),
      endsAt: day(45),
      rentalPriceCents: 5000,
      handoverMode: "self_service",
      deliveryFeeCents: 900,
    });
    expect(selfService.status).toBe(201);
    expect(selfService.body).toMatchObject({ handoverMode: "self_service", deliveryFeeCents: 0 });

    await http()
      .put("/bookings/settings")
      .set("Cookie", ownerA)
      .send({
        handoverAgency: false,
        handoverDelivery: false,
        handoverSelfService: false,
        deliveryFeeCents: 0,
      })
      .expect(422);
  });

  it("modifie les dates d'une réservation et refuse un chevauchement", async () => {
    const a = await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(50),
      endsAt: day(52),
      rentalPriceCents: 8000,
    }).expect(201);
    const b = await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(53),
      endsAt: day(55),
      rentalPriceCents: 8000,
    }).expect(201);

    const moved = await http()
      .patch(`/bookings/${a.body.id}`)
      .set("Cookie", ownerA)
      .send({ startsAt: day(49), endsAt: day(53), rentalPriceCents: 11000 });
    expect(moved.status).toBe(200);
    expect(moved.body).toMatchObject({ endsAt: day(53), rentalPriceCents: 11000 });

    const overlap = await http()
      .patch(`/bookings/${a.body.id}`)
      .set("Cookie", ownerA)
      .send({ endsAt: day(54) });
    expect(overlap.status).toBe(409);
    expect(overlap.body.message).toContain(b.body.reference);

    // Changer de véhicule déplace l'occupation.
    const switched = await http()
      .patch(`/bookings/${b.body.id}`)
      .set("Cookie", ownerA)
      .send({ vehicleId: clio });
    expect(switched.status).toBe(200);
    expect(switched.body.vehicle.id).toBe(clio);
    await http()
      .patch(`/bookings/${a.body.id}`)
      .set("Cookie", ownerA)
      .send({ endsAt: day(54) })
      .expect(200);
  });

  it("annule une réservation : le véhicule redevient libre", async () => {
    const res = await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(60),
      endsAt: day(62),
      rentalPriceCents: 7000,
    }).expect(201);
    const cancelled = await http()
      .post(`/bookings/${res.body.id}/cancel`)
      .set("Cookie", ownerA)
      .send({ reason: "Client empêché" })
      .expect(200);
    expect(cancelled.body).toMatchObject({
      status: "cancelled",
      cancellationReason: "Client empêché",
    });
    await http()
      .patch(`/bookings/${res.body.id}`)
      .set("Cookie", ownerA)
      .send({ rentalPriceCents: 1 })
      .expect(409);
    await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(60),
      endsAt: day(62),
      rentalPriceCents: 7000,
    }).expect(201);

    const list = await http().get("/bookings?scope=cancelled").set("Cookie", ownerA).expect(200);
    expect(list.body.map((b: { id: string }) => b.id)).toEqual([res.body.id]);
  });

  it("indisponibilités : un entretien bloque les réservations, puis se lève", async () => {
    const block = await http()
      .post("/availability/blocks")
      .set("Cookie", ownerA)
      .send({
        vehicleId: polo,
        kind: "maintenance",
        startsAt: day(70),
        endsAt: day(71),
        note: "Vidange",
      });
    expect(block.status).toBe(201);
    const refused = await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(70, 12),
      endsAt: day(72),
      rentalPriceCents: 7000,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.message).toContain("entretien");

    await http().delete(`/availability/blocks/${block.body.id}`).set("Cookie", ownerA).expect(204);
    await book(ownerA, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(70, 12),
      endsAt: day(72),
      rentalPriceCents: 7000,
    }).expect(201);

    // Le créneau d'une réservation ne se lève qu'en annulant la réservation.
    const blocks = await http()
      .get(`/availability/blocks?vehicleId=${polo}`)
      .set("Cookie", ownerA)
      .expect(200);
    const bookingBlock = blocks.body.find((b: { kind: string }) => b.kind === "booking");
    await http()
      .delete(`/availability/blocks/${bookingBlock.id}`)
      .set("Cookie", ownerA)
      .expect(409);
  });

  it("un véhicule avec des réservations à venir ne peut pas être retiré", async () => {
    const res = await http().post(`/fleet/vehicles/${clio}/retire`).set("Cookie", ownerA);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("VEHICLE_HAS_BOOKINGS");
  });

  it("effacer un client qui a des réservations l'anonymise", async () => {
    const paul = await customer(ownerA, "Zoé");
    const booking = await book(ownerA, {
      vehicleId: polo,
      customerId: paul,
      startsAt: day(80),
      endsAt: day(81),
      rentalPriceCents: 5000,
      handoverMode: "delivery",
      deliveryAddress: "3 place Bellecour, Lyon",
      notes: "Appeler Zoé au 06 00 00 00 00",
    }).expect(201);
    const removed = await http().delete(`/customers/${paul}`).set("Cookie", ownerA).expect(200);
    expect(removed.body).toEqual({ outcome: "anonymized" });
    const after = await http().get(`/customers/${paul}`).set("Cookie", ownerA).expect(200);
    expect(after.body).toMatchObject({
      firstName: "Client",
      lastName: "anonymisé",
      email: null,
      phone: null,
    });
    expect(after.body.archivedAt).not.toBeNull();
    const kept = await http().get(`/bookings/${booking.body.id}`).set("Cookie", ownerA).expect(200);
    expect(kept.body).toMatchObject({
      reference: booking.body.reference,
      deliveryAddress: "Adresse effacée",
      notes: null,
    });
  });

  it("recherche rapide par référence, nom du client ou immatriculation", async () => {
    const all = await http().get("/bookings?scope=all").set("Cookie", ownerA).expect(200);
    const target = all.body[0];
    const byRef = await http()
      .get("/bookings")
      .query({ scope: "all", q: target.reference.toLowerCase() })
      .set("Cookie", ownerA)
      .expect(200);
    expect(byRef.body.map((b: { id: string }) => b.id)).toEqual([target.id]);
    const byName = await http()
      .get("/bookings")
      .query({ scope: "all", q: "léa mar" })
      .set("Cookie", ownerA)
      .expect(200);
    expect(byName.body.length).toBeGreaterThan(0);
    expect(
      byName.body.every((b: { customer: { firstName: string } }) => b.customer.firstName === "Léa"),
    ).toBe(true);
    const byPlate = await http()
      .get("/bookings")
      .query({ scope: "all", q: "aa-100" })
      .set("Cookie", ownerA)
      .expect(200);
    expect(byPlate.body.every((b: { vehicle: { id: string } }) => b.vehicle.id === clio)).toBe(
      true,
    );
    expect(byPlate.body.length).toBeGreaterThan(0);
    const none = await http()
      .get("/bookings")
      .query({ scope: "all", q: target.reference })
      .set("Cookie", ownerB)
      .expect(200);
    expect(none.body).toEqual([]);
  });

  it("une autre agence ne voit ni ne touche les réservations de A", async () => {
    const list = await http().get("/bookings?scope=all").set("Cookie", ownerA).expect(200);
    const target = list.body[0];
    await http().get(`/bookings/${target.id}`).set("Cookie", ownerB).expect(404);
    await http()
      .patch(`/bookings/${target.id}`)
      .set("Cookie", ownerB)
      .send({ rentalPriceCents: 1 })
      .expect(404);
    await http().post(`/bookings/${target.id}/cancel`).set("Cookie", ownerB).send({}).expect(404);
    const listB = await http().get("/bookings?scope=all").set("Cookie", ownerB).expect(200);
    expect(listB.body).toEqual([]);
    // B ne peut pas réserver un véhicule de A, ni A un client de B.
    const res = await book(ownerB, {
      vehicleId: clio,
      customerId: customerB,
      startsAt: day(90),
      endsAt: day(91),
      rentalPriceCents: 100,
    });
    expect(res.status).toBe(422);
    expect(res.body.details[0].field).toBe("vehicleId");
    const res2 = await book(ownerA, {
      vehicleId: polo,
      customerId: customerB,
      startsAt: day(90),
      endsAt: day(91),
      rentalPriceCents: 100,
    });
    expect(res2.status).toBe(422);
    expect(res2.body.details[0].field).toBe("customerId");
  });

  it("droits : l'agent réserve, le comptable consulte, aucun ne règle les modes de remise", async () => {
    const agent = await member(ownerA, "agent");
    const accountant = await member(ownerA, "accountant");
    await book(agent, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(100),
      endsAt: day(101),
      rentalPriceCents: 5000,
    }).expect(201);
    await http().get("/bookings").set("Cookie", accountant).expect(200);
    await book(accountant, {
      vehicleId: polo,
      customerId: lea,
      startsAt: day(102),
      endsAt: day(103),
      rentalPriceCents: 5000,
    }).expect(403);
    const settings = {
      handoverAgency: true,
      handoverDelivery: false,
      handoverSelfService: false,
      deliveryFeeCents: 0,
    };
    await http().put("/bookings/settings").set("Cookie", agent).send(settings).expect(403);
    await http()
      .post("/availability/blocks")
      .set("Cookie", agent)
      .send({ vehicleId: polo, kind: "unavailable", startsAt: day(110), endsAt: day(111) })
      .expect(403);
  });
});
