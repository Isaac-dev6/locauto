import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { withTenant, type DbHandle } from "../src/client.js";
import { auditLogs, vehicles } from "../src/schema.js";
import { createOrganization, openTestDb, resetTestDatabase } from "./helpers.js";

describe("isolation entre loueurs (Row-Level Security)", () => {
  let handle: DbHandle;
  let orgA: string;
  let orgB: string;
  let vehicleA: string;

  beforeAll(async () => {
    await resetTestDatabase();
    handle = openTestDb();
    orgA = await createOrganization(handle, "Agence A");
    orgB = await createOrganization(handle, "Agence B");
    vehicleA = await withTenant(handle.db, orgA, async (tx) => {
      const [row] = await tx
        .insert(vehicles)
        .values({ organizationId: orgA, registration: "AA-123-AA", make: "Peugeot", model: "208" })
        .returning({ id: vehicles.id });
      return row!.id;
    });
  });

  afterAll(async () => {
    await handle.close();
  });

  it("le loueur A voit son véhicule", async () => {
    const rows = await withTenant(handle.db, orgA, (tx) => tx.select().from(vehicles));
    expect(rows.map((r) => r.id)).toEqual([vehicleA]);
  });

  it("le loueur B ne voit pas le véhicule de A", async () => {
    const rows = await withTenant(handle.db, orgB, (tx) => tx.select().from(vehicles));
    expect(rows).toHaveLength(0);
  });

  it("sans contexte d'organisation, aucune ligne n'est visible", async () => {
    const rows = await handle.db.select().from(vehicles);
    expect(rows).toHaveLength(0);
  });

  it("le loueur B ne peut pas modifier le véhicule de A", async () => {
    const updated = await withTenant(handle.db, orgB, (tx) =>
      tx
        .update(vehicles)
        .set({ model: "piraté" })
        .where(eq(vehicles.id, vehicleA))
        .returning({ id: vehicles.id }),
    );
    expect(updated).toHaveLength(0);
    const [row] = await withTenant(handle.db, orgA, (tx) =>
      tx.select().from(vehicles).where(eq(vehicles.id, vehicleA)),
    );
    expect(row?.model).toBe("208");
  });

  it("le loueur B ne peut pas supprimer le véhicule de A", async () => {
    const deleted = await withTenant(handle.db, orgB, (tx) =>
      tx.delete(vehicles).where(eq(vehicles.id, vehicleA)).returning({ id: vehicles.id }),
    );
    expect(deleted).toHaveLength(0);
  });

  it("le loueur B ne peut pas créer un véhicule au nom de A", async () => {
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx
          .insert(vehicles)
          .values({ organizationId: orgA, registration: "BB-666-BB", make: "X", model: "Y" }),
      ),
    ).rejects.toThrow();
  });

  it("refuse un identifiant d'organisation mal formé", async () => {
    await expect(
      withTenant(handle.db, "'; drop table vehicles; --", async () => 1),
    ).rejects.toThrow(/invalide/);
  });

  it("le journal d'audit est en ajout seul", async () => {
    await withTenant(handle.db, orgA, (tx) =>
      tx.insert(auditLogs).values({
        organizationId: orgA,
        action: "vehicle.create",
        entityType: "vehicle",
        entityId: vehicleA,
      }),
    );
    await expect(
      withTenant(handle.db, orgA, (tx) => tx.execute(sql`UPDATE audit_logs SET action = 'x'`)),
    ).rejects.toThrow();
    await expect(
      withTenant(handle.db, orgA, (tx) => tx.execute(sql`DELETE FROM audit_logs`)),
    ).rejects.toThrow();
    const rows = await withTenant(handle.db, orgA, (tx) => tx.select().from(auditLogs));
    expect(rows).toHaveLength(1);
  });
});
