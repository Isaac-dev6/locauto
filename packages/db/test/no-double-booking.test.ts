import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isExclusionViolation, withTenant, type DbHandle } from "../src/client.js";
import { availabilityBlocks, vehicles } from "../src/schema.js";
import { createOrganization, openTestDb, resetTestDatabase } from "./helpers.js";

/** Plage semi-ouverte [début, fin) au format PostgreSQL. */
const range = (start: string, end: string) => `[${start},${end})`;

describe("anti double réservation (contrainte d'exclusion)", () => {
  let handle: DbHandle;
  let org: string;
  let otherOrg: string;
  let otherOrgVehicle: string;

  const newVehicle = (organizationId: string, registration: string) =>
    withTenant(handle.db, organizationId, async (tx) => {
      const [row] = await tx
        .insert(vehicles)
        .values({
          organizationId,
          registration: registration.replaceAll("-", ""),
          make: "Renault",
          model: "Clio",
        })
        .returning({ id: vehicles.id });
      return row!.id;
    });

  const block = (vehicleId: string, period: string, active = true, organizationId = org) =>
    withTenant(handle.db, organizationId, (tx) =>
      tx.insert(availabilityBlocks).values({
        organizationId,
        vehicleId,
        kind: "unavailable",
        period,
        active,
      }),
    );

  beforeAll(async () => {
    await resetTestDatabase();
    handle = openTestDb();
    org = await createOrganization(handle, "Agence");
    otherOrg = await createOrganization(handle, "Autre agence");
    otherOrgVehicle = await newVehicle(otherOrg, "ZZ-999-ZZ");
  });

  afterAll(async () => {
    await handle.close();
  });

  it("refuse deux blocages qui se chevauchent sur le même véhicule", async () => {
    const vehicle = await newVehicle(org, "AB-001-CD");
    await block(vehicle, range("2026-12-01 10:00+00", "2026-12-05 10:00+00"));
    const error = await block(vehicle, range("2026-12-04 08:00+00", "2026-12-06 08:00+00")).catch(
      (e: unknown) => e,
    );
    expect(isExclusionViolation(error)).toBe(true);
  });

  it("accepte un retour et un départ à la même heure (plages contiguës)", async () => {
    const vehicle = await newVehicle(org, "AB-002-CD");
    await block(vehicle, range("2026-12-01 10:00+00", "2026-12-03 10:00+00"));
    await expect(
      block(vehicle, range("2026-12-03 10:00+00", "2026-12-04 10:00+00")),
    ).resolves.toBeDefined();
  });

  it("accepte la même période sur deux véhicules différents", async () => {
    const v1 = await newVehicle(org, "AB-003-CD");
    const v2 = await newVehicle(org, "AB-004-CD");
    const period = range("2026-12-10 09:00+00", "2026-12-12 09:00+00");
    await block(v1, period);
    await expect(block(v2, period)).resolves.toBeDefined();
  });

  it("un blocage annulé (inactif) libère le créneau", async () => {
    const vehicle = await newVehicle(org, "AB-005-CD");
    const period = range("2026-12-15 09:00+00", "2026-12-16 09:00+00");
    await block(vehicle, period, false);
    await expect(block(vehicle, period)).resolves.toBeDefined();
  });

  it("refuse une plage vide ou inversée", async () => {
    const vehicle = await newVehicle(org, "AB-006-CD");
    await expect(
      block(vehicle, range("2026-12-20 10:00+00", "2026-12-20 10:00+00")),
    ).rejects.toThrow();
    await expect(
      block(vehicle, range("2026-12-21 10:00+00", "2026-12-20 10:00+00")),
    ).rejects.toThrow();
  });

  it("refuse un blocage sur le véhicule d'une autre organisation", async () => {
    await expect(
      block(otherOrgVehicle, range("2026-12-01 10:00+00", "2026-12-02 10:00+00")),
    ).rejects.toThrow();
  });

  it("sur 20 demandes simultanées pour le même créneau, une seule réussit", async () => {
    const vehicle = await newVehicle(org, "AB-007-CD");
    const attempts = Array.from({ length: 20 }, (_, i) =>
      // Des plages légèrement différentes mais toutes chevauchantes.
      block(
        vehicle,
        range(`2027-01-10 ${String(8 + (i % 4)).padStart(2, "0")}:00+00`, "2027-01-12 10:00+00"),
      ),
    );
    const results = await Promise.allSettled(attempts);
    const ok = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(rejected).toHaveLength(19);
    expect(rejected.every((r) => isExclusionViolation(r.reason))).toBe(true);
  });
});
