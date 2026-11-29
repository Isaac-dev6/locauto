import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { withTenant, type DbHandle } from "../src/client.js";
import {
  availabilityBlocks,
  bookingSettings,
  bookings,
  customers,
  vehicles,
} from "../src/schema.js";
import { createOrganization, openTestDb, resetTestDatabase } from "./helpers.js";

describe("réservations : isolation entre agences et cohérence", () => {
  let handle: DbHandle;
  let orgA: string;
  let orgB: string;
  let vehicleA: string;
  let customerA: string;
  let vehicleB: string;
  let customerB: string;
  let bookingA: string;

  const seed = (organizationId: string, registration: string) =>
    withTenant(handle.db, organizationId, async (tx) => {
      const [v] = await tx
        .insert(vehicles)
        .values({ organizationId, registration, make: "Peugeot", model: "208" })
        .returning({ id: vehicles.id });
      const [c] = await tx
        .insert(customers)
        .values({ organizationId, firstName: "Léa", lastName: "Durand" })
        .returning({ id: customers.id });
      return { vehicle: v!.id, customer: c!.id };
    });

  const booking = (
    organizationId: string,
    vehicleId: string,
    customerId: string,
    reference: string,
  ) => ({
    organizationId,
    vehicleId,
    customerId,
    reference,
    startsAt: new Date("2027-03-01T09:00:00Z"),
    endsAt: new Date("2027-03-04T09:00:00Z"),
    rentalPriceCents: 15000,
  });

  beforeAll(async () => {
    await resetTestDatabase();
    handle = openTestDb();
    orgA = await createOrganization(handle, "Agence A");
    orgB = await createOrganization(handle, "Agence B");
    ({ vehicle: vehicleA, customer: customerA } = await seed(orgA, "AA123AA"));
    ({ vehicle: vehicleB, customer: customerB } = await seed(orgB, "BB123BB"));
    bookingA = await withTenant(handle.db, orgA, async (tx) => {
      const [row] = await tx
        .insert(bookings)
        .values(booking(orgA, vehicleA, customerA, "ABCD-1234"))
        .returning({ id: bookings.id });
      await tx.insert(availabilityBlocks).values({
        organizationId: orgA,
        vehicleId: vehicleA,
        kind: "booking",
        bookingId: row!.id,
        period: "[2027-03-01 09:00+00,2027-03-04 09:00+00)",
      });
      await tx.insert(bookingSettings).values({ organizationId: orgA, handoverDelivery: true });
      return row!.id;
    });
  });

  afterAll(async () => {
    await handle.close();
  });

  it("l'agence B ne voit ni les réservations ni les réglages de A", async () => {
    const rows = await withTenant(handle.db, orgB, (tx) => tx.select().from(bookings));
    expect(rows).toHaveLength(0);
    const settings = await withTenant(handle.db, orgB, (tx) => tx.select().from(bookingSettings));
    expect(settings).toHaveLength(0);
    const own = await withTenant(handle.db, orgA, (tx) => tx.select().from(bookings));
    expect(own.map((r) => r.id)).toEqual([bookingA]);
  });

  it("l'agence B ne peut ni modifier ni annuler la réservation de A", async () => {
    const updated = await withTenant(handle.db, orgB, (tx) =>
      tx
        .update(bookings)
        .set({ rentalPriceCents: 1 })
        .where(eq(bookings.id, bookingA))
        .returning({ id: bookings.id }),
    );
    expect(updated).toHaveLength(0);
    const deleted = await withTenant(handle.db, orgB, (tx) =>
      tx.delete(bookings).where(eq(bookings.id, bookingA)).returning({ id: bookings.id }),
    );
    expect(deleted).toHaveLength(0);
  });

  it("une réservation ne peut pas viser le véhicule ou le client d'une autre agence", async () => {
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx.insert(bookings).values(booking(orgB, vehicleA, customerB, "ZZZZ-0001")),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(handle.db, orgB, (tx) =>
        tx.insert(bookings).values(booking(orgB, vehicleB, customerA, "ZZZZ-0002")),
      ),
    ).rejects.toThrow();
  });

  it("un client qui a des réservations ne peut pas être supprimé", async () => {
    await expect(
      withTenant(handle.db, orgA, (tx) => tx.delete(customers).where(eq(customers.id, customerA))),
    ).rejects.toThrow();
  });

  it("un blocage de type réservation exige une réservation, et seulement lui", async () => {
    await expect(
      withTenant(handle.db, orgA, (tx) =>
        tx.insert(availabilityBlocks).values({
          organizationId: orgA,
          vehicleId: vehicleA,
          kind: "booking",
          period: "[2027-04-01 09:00+00,2027-04-02 09:00+00)",
        }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(handle.db, orgA, (tx) =>
        tx.insert(availabilityBlocks).values({
          organizationId: orgA,
          vehicleId: vehicleA,
          kind: "maintenance",
          bookingId: bookingA,
          period: "[2027-04-01 09:00+00,2027-04-02 09:00+00)",
        }),
      ),
    ).rejects.toThrow();
  });

  it("refuse une livraison sans adresse et des frais de livraison hors livraison", async () => {
    await expect(
      withTenant(handle.db, orgA, (tx) =>
        tx
          .insert(bookings)
          .values({ ...booking(orgA, vehicleA, customerA, "ZZZZ-0003"), handoverMode: "delivery" }),
      ),
    ).rejects.toThrow();
    await expect(
      withTenant(handle.db, orgA, (tx) =>
        tx
          .insert(bookings)
          .values({ ...booking(orgA, vehicleA, customerA, "ZZZZ-0004"), deliveryFeeCents: 500 }),
      ),
    ).rejects.toThrow();
  });
});
