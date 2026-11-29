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

/** Plus petit PNG valide (1 × 1 pixel). */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
/** En-tête JPEG suffisant pour la reconnaissance du format. */
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);

describe("photos des véhicules", () => {
  let t: TestContext;
  let n = 0;
  const http = () => request(t.app.getHttpServer());
  const email = (p: string) => `${p}${++n}@photos.fr`;

  let ownerA: string;
  let orgA: string;
  let ownerB: string;
  let vehicleA: string;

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

  const upload = (cookie: string, vehicleId: string, data: Buffer, type = "image/png") =>
    http()
      .post(`/fleet/vehicles/${vehicleId}/photos`)
      .set("Cookie", cookie)
      .set("Content-Type", type)
      .send(data);

  beforeAll(async () => {
    await resetTestDatabase();
    t = await createTestApp();
    ownerA = await signupAndLogin(t, email("proprio-a"));
    orgA = await createOrg(ownerA, "Agence A");
    ownerB = await signupAndLogin(t, email("proprio-b"));
    await createOrg(ownerB, "Agence B");
    const res = await http()
      .post("/fleet/vehicles")
      .set("Cookie", ownerA)
      .send({ registration: "AB123CD", make: "Renault", model: "Clio" });
    vehicleA = res.body.id;
    expect(res.body.coverPhotoId).toBeNull();
  });

  afterAll(async () => {
    await t.close();
  });

  it("ajoute une photo, la renvoie telle quelle et en fait la photo principale", async () => {
    const res = await upload(ownerA, vehicleA, PNG);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ contentType: "image/png", byteSize: PNG.length, position: 0 });

    const content = await http()
      .get(`/fleet/vehicles/${vehicleA}/photos/${res.body.id}`)
      .set("Cookie", ownerA)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(content.status).toBe(200);
    expect(content.headers["content-type"]).toBe("image/png");
    expect(content.headers["cache-control"]).toContain("private");
    expect(content.headers["x-content-type-options"]).toBe("nosniff");
    expect(Buffer.compare(content.body as Buffer, PNG)).toBe(0);

    const vehicle = await http().get(`/fleet/vehicles/${vehicleA}`).set("Cookie", ownerA);
    expect(vehicle.body.coverPhotoId).toBe(res.body.id);
    const list = await http().get("/fleet/vehicles").set("Cookie", ownerA);
    expect(list.body[0].coverPhotoId).toBe(res.body.id);

    const logs = await withTenant(t.db.db, orgA, (tx) =>
      tx.select().from(auditLogs).where(eq(auditLogs.action, "vehicle.photo.add")),
    );
    expect(logs).toHaveLength(1);
    expect(logs[0]!.entityId).toBe(vehicleA);
  });

  it("reconnaît le format d'après le contenu, pas d'après l'en-tête", async () => {
    const jpeg = await upload(ownerA, vehicleA, JPEG, "image/png");
    expect(jpeg.status).toBe(201);
    expect(jpeg.body.contentType).toBe("image/jpeg");

    const fake = await upload(ownerA, vehicleA, Buffer.from("<svg onload=alert(1)>"), "image/png");
    expect(fake.status).toBe(415);
    expect(fake.body.code).toBe("UNSUPPORTED_PHOTO");

    const json = await http()
      .post(`/fleet/vehicles/${vehicleA}/photos`)
      .set("Cookie", ownerA)
      .send({ photo: "x" });
    expect(json.status).toBe(415);
  });

  it("refuse une photo de plus de 3 Mo", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(3 * 1024 * 1024)]);
    const res = await upload(ownerA, vehicleA, big);
    expect(res.status).toBe(413);
    expect(res.body.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("change la photo principale, puis la supprime : la suivante prend sa place", async () => {
    const photos = await http().get(`/fleet/vehicles/${vehicleA}/photos`).set("Cookie", ownerA);
    expect(photos.body).toHaveLength(2);
    const [first, second] = photos.body as Array<{ id: string }>;

    const cover = await http()
      .post(`/fleet/vehicles/${vehicleA}/photos/${second!.id}/cover`)
      .set("Cookie", ownerA);
    expect(cover.status).toBe(200);
    expect(cover.body.map((p: { id: string }) => p.id)).toEqual([second!.id, first!.id]);
    const vehicle = await http().get(`/fleet/vehicles/${vehicleA}`).set("Cookie", ownerA);
    expect(vehicle.body.coverPhotoId).toBe(second!.id);

    const removed = await http()
      .delete(`/fleet/vehicles/${vehicleA}/photos/${second!.id}`)
      .set("Cookie", ownerA);
    expect(removed.status).toBe(200);
    expect(removed.body.map((p: { id: string }) => p.id)).toEqual([first!.id]);
    const after = await http().get(`/fleet/vehicles/${vehicleA}`).set("Cookie", ownerA);
    expect(after.body.coverPhotoId).toBe(first!.id);
  });

  it("limite le nombre de photos par véhicule à 12", async () => {
    const current = await http().get(`/fleet/vehicles/${vehicleA}/photos`).set("Cookie", ownerA);
    for (let i = current.body.length; i < 12; i++) {
      await upload(ownerA, vehicleA, PNG).expect(201);
    }
    const res = await upload(ownerA, vehicleA, PNG);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("PHOTO_LIMIT");
  });

  it("isolation : une autre agence ne voit, n'ajoute ni ne supprime les photos de A", async () => {
    const photos = await http().get(`/fleet/vehicles/${vehicleA}/photos`).set("Cookie", ownerA);
    const photoId = photos.body[0].id as string;

    await http().get(`/fleet/vehicles/${vehicleA}/photos`).set("Cookie", ownerB).expect(404);
    await http()
      .get(`/fleet/vehicles/${vehicleA}/photos/${photoId}`)
      .set("Cookie", ownerB)
      .expect(404);
    await upload(ownerB, vehicleA, PNG).expect(404);
    await http()
      .delete(`/fleet/vehicles/${vehicleA}/photos/${photoId}`)
      .set("Cookie", ownerB)
      .expect(404);
    await http()
      .post(`/fleet/vehicles/${vehicleA}/photos/${photoId}/cover`)
      .set("Cookie", ownerB)
      .expect(404);

    const still = await http().get(`/fleet/vehicles/${vehicleA}/photos`).set("Cookie", ownerA);
    expect(still.body).toHaveLength(12);
  });

  it("un agent voit les photos mais ne peut ni en ajouter ni en supprimer ; sans session, rien", async () => {
    const agent = await member(ownerA, "agent");
    const photos = await http().get(`/fleet/vehicles/${vehicleA}/photos`).set("Cookie", agent);
    expect(photos.status).toBe(200);
    const photoId = photos.body[0].id as string;
    await http()
      .get(`/fleet/vehicles/${vehicleA}/photos/${photoId}`)
      .set("Cookie", agent)
      .expect(200);
    await upload(agent, vehicleA, PNG).expect(403);
    await http()
      .delete(`/fleet/vehicles/${vehicleA}/photos/${photoId}`)
      .set("Cookie", agent)
      .expect(403);
    await http().get(`/fleet/vehicles/${vehicleA}/photos/${photoId}`).expect(401);
  });

  it("la photo principale accompagne le véhicule dans le planning et les réservations", async () => {
    const photos = await http().get(`/fleet/vehicles/${vehicleA}/photos`).set("Cookie", ownerA);
    const from = new Date().toISOString();
    const to = new Date(Date.now() + 7 * 86_400_000).toISOString();
    const planning = await http()
      .get("/bookings/planning")
      .query({ from, to })
      .set("Cookie", ownerA);
    expect(planning.status).toBe(200);
    expect(planning.body.vehicles[0].coverPhotoId).toBe(photos.body[0].id);
  });
});
