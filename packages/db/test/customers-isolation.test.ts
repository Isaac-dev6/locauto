import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { withTenant, type DbHandle } from "../src/client.js";
import { customers } from "../src/schema.js";
import { createOrganization, openTestDb, resetTestDatabase } from "./helpers.js";

describe("isolation des clients entre agences (Row-Level Security)", () => {
  let handle: DbHandle;
  let orgA: string;
  let orgB: string;
  let customerA: string;

  beforeAll(async () => {
    await resetTestDatabase();
    handle = openTestDb();
    orgA = await createOrganization(handle, "Agence A");
    orgB = await createOrganization(handle, "Agence B");
    customerA = await withTenant(handle.db, orgA, async (tx) => {
      const [row] = await tx
        .insert(customers)
        .values({
          organizationId: orgA,
          firstName: "Léa",
          lastName: "Durand",
          email: "lea@exemple.fr",
        })
        .returning({ id: customers.id });
      return row!.id;
    });
  });

  afterAll(async () => {
    await handle.close();
  });

  it("l'agence A voit son client, l'agence B non, et personne hors contexte", async () => {
    const a = await withTenant(handle.db, orgA, (tx) => tx.select().from(customers));
    const b = await withTenant(handle.db, orgB, (tx) => tx.select().from(customers));
    const none = await handle.db.select().from(customers);
    expect(a.map((c) => c.id)).toEqual([customerA]);
    expect(b).toHaveLength(0);
    expect(none).toHaveLength(0);
  });

  it("l'agence B ne peut ni modifier, ni supprimer, ni créer un client au nom de A", async () => {
    const updated = await withTenant(handle.db, orgB, (tx) =>
      tx.update(customers).set({ lastName: "X" }).where(eq(customers.id, customerA)).returning(),
    );
    const deleted = await withTenant(handle.db, orgB, (tx) =>
      tx.delete(customers).where(eq(customers.id, customerA)).returning(),
    );
    expect(updated).toHaveLength(0);
    expect(deleted).toHaveLength(0);
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx.insert(customers).values({ organizationId: orgA, firstName: "X", lastName: "Y" }),
      ),
    ).rejects.toThrow();
  });
});
