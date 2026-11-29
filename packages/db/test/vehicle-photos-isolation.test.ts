import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { withTenant, type DbHandle } from "../src/client.js";
import { vehiclePhotos, vehicles } from "../src/schema.js";
import { createOrganization, openTestDb, resetTestDatabase } from "./helpers.js";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

describe("isolation des photos de véhicules entre agences (Row-Level Security)", () => {
  let handle: DbHandle;
  let orgA: string;
  let orgB: string;
  let vehicleA: string;
  let vehicleB: string;
  let photoA: string;

  const seedVehicle = (organizationId: string, registration: string) =>
    withTenant(handle.db, organizationId, async (tx) => {
      const [row] = await tx
        .insert(vehicles)
        .values({ organizationId, registration, make: "Peugeot", model: "208" })
        .returning({ id: vehicles.id });
      return row!.id;
    });

  beforeAll(async () => {
    await resetTestDatabase();
    handle = openTestDb();
    orgA = await createOrganization(handle, "Agence A");
    orgB = await createOrganization(handle, "Agence B");
    vehicleA = await seedVehicle(orgA, "AA123AA");
    vehicleB = await seedVehicle(orgB, "BB123BB");
    photoA = await withTenant(handle.db, orgA, async (tx) => {
      const [row] = await tx
        .insert(vehiclePhotos)
        .values({
          organizationId: orgA,
          vehicleId: vehicleA,
          contentType: "image/jpeg",
          byteSize: JPEG.length,
          data: JPEG,
        })
        .returning({ id: vehiclePhotos.id });
      return row!.id;
    });
  });

  afterAll(async () => {
    await handle.close();
  });

  it("l'agence A voit sa photo et son contenu, l'agence B non, et personne hors contexte", async () => {
    const a = await withTenant(handle.db, orgA, (tx) => tx.select().from(vehiclePhotos));
    const b = await withTenant(handle.db, orgB, (tx) => tx.select().from(vehiclePhotos));
    const none = await handle.db.select().from(vehiclePhotos);
    expect(a.map((p) => p.id)).toEqual([photoA]);
    expect(Buffer.compare(a[0]!.data, JPEG)).toBe(0);
    expect(b).toHaveLength(0);
    expect(none).toHaveLength(0);
  });

  it("l'agence B ne peut ni modifier, ni supprimer, ni ajouter une photo au nom de A", async () => {
    const updated = await withTenant(handle.db, orgB, (tx) =>
      tx.update(vehiclePhotos).set({ position: 3 }).where(eq(vehiclePhotos.id, photoA)).returning(),
    );
    const deleted = await withTenant(handle.db, orgB, (tx) =>
      tx.delete(vehiclePhotos).where(eq(vehiclePhotos.id, photoA)).returning(),
    );
    expect(updated).toHaveLength(0);
    expect(deleted).toHaveLength(0);
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx.insert(vehiclePhotos).values({
          organizationId: orgA,
          vehicleId: vehicleA,
          contentType: "image/jpeg",
          byteSize: JPEG.length,
          data: JPEG,
        }),
      ),
    ).rejects.toThrow();
  });

  it("l'agence B ne peut pas rattacher sa photo à un véhicule de A", async () => {
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx.insert(vehiclePhotos).values({
          organizationId: orgB,
          vehicleId: vehicleA,
          contentType: "image/jpeg",
          byteSize: JPEG.length,
          data: JPEG,
        }),
      ),
    ).rejects.toThrow();
  });

  it("refuse un format non image ou une taille incohérente", async () => {
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx.insert(vehiclePhotos).values({
          organizationId: orgB,
          vehicleId: vehicleB,
          contentType: "application/pdf",
          byteSize: JPEG.length,
          data: JPEG,
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx.insert(vehiclePhotos).values({
          organizationId: orgB,
          vehicleId: vehicleB,
          contentType: "image/jpeg",
          byteSize: 999,
          data: JPEG,
        }),
      ),
    ).rejects.toThrow();
  });

  it("les photos disparaissent avec leur véhicule", async () => {
    await withTenant(handle.db, orgA, (tx) => tx.delete(vehicles).where(eq(vehicles.id, vehicleA)));
    const a = await withTenant(handle.db, orgA, (tx) => tx.select().from(vehiclePhotos));
    expect(a).toHaveLength(0);
  });
});
