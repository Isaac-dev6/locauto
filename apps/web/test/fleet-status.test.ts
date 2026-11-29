import { describe, expect, it } from "vitest";
import type { PlanningBlock } from "../lib/bookings";
import { dailyOccupancy, vehicleState } from "../lib/fleet-status";

const block = (
  kind: PlanningBlock["kind"],
  startsAt: string,
  endsAt: string,
  customerName?: string,
): PlanningBlock => ({
  id: `${kind}-${startsAt}`,
  vehicleId: "v1",
  kind,
  note: kind === "booking" ? null : "Vidange",
  startsAt,
  endsAt,
  booking: customerName
    ? { id: "b1", reference: "ABCD-1234", handoverMode: "agency", customerName }
    : null,
});

describe("vehicleState", () => {
  const now = new Date("2026-12-02T10:00:00Z");

  it("sans occupation : disponible, sans échéance", () => {
    expect(vehicleState([], now)).toEqual({ status: "available", until: null, next: null });
  });

  it("pendant une réservation : en location jusqu'au retour, puis la suivante", () => {
    const state = vehicleState(
      [
        block("maintenance", "2026-12-06T08:00:00Z", "2026-12-06T18:00:00Z"),
        block("booking", "2026-12-01T09:00:00Z", "2026-12-03T18:00:00Z", "Léa Durand"),
      ],
      now,
    );
    expect(state.status).toBe("rented");
    expect(state.until).toBe("2026-12-03T18:00:00Z");
    expect(state.next).toEqual({
      kind: "maintenance",
      startsAt: "2026-12-06T08:00:00Z",
      label: "Vidange",
    });
  });

  it("la fin d'une plage est exclue : le véhicule est rendu à l'heure du retour", () => {
    const state = vehicleState(
      [block("booking", "2026-12-01T09:00:00Z", "2026-12-02T10:00:00Z", "Léa Durand")],
      now,
    );
    expect(state.status).toBe("available");
  });

  it("en entretien", () => {
    const state = vehicleState(
      [block("maintenance", "2026-12-02T08:00:00Z", "2026-12-02T18:00:00Z")],
      now,
    );
    expect(state.status).toBe("maintenance");
  });
});

describe("dailyOccupancy", () => {
  it("marque chaque jour touché, dans le fuseau de l'agence", () => {
    const days = dailyOccupancy(
      // Du 2 déc. 23:30 au 4 déc. 00:30 à Paris : touche les 2, 3 et 4 décembre.
      [block("booking", "2026-12-02T22:30:00Z", "2026-12-03T23:30:00Z", "Léa Durand")],
      "2026-12-01",
      5,
      "Europe/Paris",
    );
    expect(days.map((d) => d.kind)).toEqual([null, "booking", "booking", "booking", null]);
  });
});
