import { describe, expect, it } from "vitest";
import type { Booking, Planning } from "../lib/bookings";
import { dayTimeline, movementsOfDay, todayTasks } from "../lib/today";

const booking = (over: Partial<Booking>): Booking => ({
  id: "b1",
  reference: "ABCD-1234",
  vehicleId: "v1",
  customerId: "c1",
  startsAt: "2026-12-02T09:00:00Z",
  endsAt: "2026-12-04T09:00:00Z",
  status: "confirmed",
  handoverMode: "agency",
  deliveryAddress: null,
  rentalPriceCents: 12000,
  deliveryFeeCents: 0,
  totalCents: 12000,
  notes: null,
  cancelledAt: null,
  cancellationReason: null,
  createdAt: "2026-11-30T09:00:00Z",
  vehicle: {
    id: "v1",
    registration: "AB123CD",
    make: "Renault",
    model: "Clio",
    category: "city",
    color: "Blanc",
    coverPhotoId: null,
  },
  customer: {
    id: "c1",
    firstName: "Léa",
    lastName: "Durand",
    companyName: null,
    email: null,
    phone: null,
  },
  ...over,
});

const today = { from: "2026-12-01T23:00:00Z", to: "2026-12-02T23:00:00Z" };
const tomorrow = { from: "2026-12-02T23:00:00Z", to: "2026-12-03T23:00:00Z" };

describe("movementsOfDay", () => {
  it("réunit départs et retours dans l'ordre de l'heure", () => {
    const d = booking({ id: "d", startsAt: "2026-12-02T14:00:00Z" });
    const r = booking({ id: "r", endsAt: "2026-12-02T08:00:00Z" });
    expect(movementsOfDay([d], [r]).map((m) => [m.kind, m.booking.id])).toEqual([
      ["return", "r"],
      ["departure", "d"],
    ]);
  });
});

describe("todayTasks", () => {
  it("sans livraison, boîte à clés ni immobilisation : rien à faire", () => {
    expect(
      todayTasks({ fleetSize: 1, departures: [booking({})], planning: null, today, tomorrow }),
    ).toEqual([]);
  });

  it("flotte vide : invite à ajouter le premier véhicule", () => {
    expect(
      todayTasks({ fleetSize: 0, departures: [], planning: null, today, tomorrow }).map(
        (t) => t.href,
      ),
    ).toEqual(["/pro/flotte/nouveau"]);
  });

  it("liste livraisons, boîtes à clés, entretiens du jour et départs de demain", () => {
    const planning: Planning = {
      vehicles: [
        {
          id: "v2",
          registration: "EF456GH",
          make: "Peugeot",
          model: "3008",
          category: "suv",
          color: null,
          coverPhotoId: null,
        },
      ],
      blocks: [
        {
          id: "m",
          vehicleId: "v2",
          kind: "maintenance",
          note: "Vidange",
          startsAt: "2026-12-02T07:00:00Z",
          endsAt: "2026-12-02T12:00:00Z",
          booking: null,
        },
        // Entretien commencé hier : déjà connu, pas une tâche du jour.
        {
          id: "old",
          vehicleId: "v2",
          kind: "unavailable",
          note: null,
          startsAt: "2026-12-01T07:00:00Z",
          endsAt: "2026-12-02T12:00:00Z",
          booking: null,
        },
        {
          id: "t1",
          vehicleId: "v2",
          kind: "booking",
          note: null,
          startsAt: "2026-12-03T08:00:00Z",
          endsAt: "2026-12-04T08:00:00Z",
          booking: {
            id: "b9",
            reference: "ZZZZ-0000",
            handoverMode: "agency",
            customerName: "Hugo Martin",
          },
        },
      ],
    };
    const tasks = todayTasks({
      fleetSize: 2,
      departures: [
        booking({
          id: "liv",
          handoverMode: "delivery",
          deliveryAddress: "3 rue Oberkampf, Paris",
          startsAt: "2026-12-02T10:00:00Z",
        }),
        booking({ id: "box", handoverMode: "self_service", startsAt: "2026-12-02T06:00:00Z" }),
      ],
      planning,
      today,
      tomorrow,
    });
    expect(tasks.map((t) => [t.title, t.detail])).toEqual([
      ["Clés à déposer dans la boîte", "Renault Clio · ABCD-1234"],
      ["Entretien", "Peugeot 3008 · Vidange"],
      ["Livraison chez le client", "Renault Clio · 3 rue Oberkampf, Paris"],
      ["1 véhicule à préparer pour demain", "Voir les départs dans le planning"],
    ]);
  });
});

describe("dayTimeline", () => {
  const mv = (id: string, at: string) => ({
    kind: "departure" as const,
    at,
    booking: booking({ id, startsAt: at }),
  });

  it("répartit les étiquettes proches sur plusieurs lignes, dans le fuseau de l'agence", () => {
    // 8 h 30, 9 h 15, 11 h, 14 h 30 à Paris (UTC+1 en décembre).
    const t = dayTimeline(
      [
        mv("a", "2026-12-02T07:30:00Z"),
        mv("b", "2026-12-02T08:15:00Z"),
        mv("c", "2026-12-02T10:00:00Z"),
        mv("d", "2026-12-02T13:30:00Z"),
      ],
      "Europe/Paris",
    );
    expect(t.items.map((i) => [i.hour, i.lane])).toEqual([
      [8.5, 0],
      [9.25, 1],
      [11, 2],
      [14.5, 0],
    ]);
    expect([t.start, t.end]).toEqual([7, 21]);
  });

  it("une étiquette de fin de journée, tournée vers la gauche, ne recouvre pas la précédente", () => {
    // 14 h 30 puis 18 h à Paris : la seconde s'étend vers 14 h 30, donc autre ligne.
    const t = dayTimeline(
      [mv("a", "2026-12-02T13:30:00Z"), mv("b", "2026-12-02T17:00:00Z")],
      "Europe/Paris",
    );
    expect(t.items.map((i) => [i.lane, i.alignEnd])).toEqual([
      [0, false],
      [1, true],
    ]);
  });

  it("élargit la plage pour un retour tardif", () => {
    const t = dayTimeline([mv("a", "2026-12-02T21:40:00Z")], "Europe/Paris");
    expect([t.start, t.end]).toEqual([7, 23]);
  });
});
