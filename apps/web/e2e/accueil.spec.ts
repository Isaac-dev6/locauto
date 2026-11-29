import { expect, test } from "@playwright/test";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

/** Date du jour à Paris (fuseau de l'agence), décalée de `n` jours, au format AAAA-MM-JJ. */
function parisDay(n = 0): string {
  const d = new Date(Date.now() + n * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(d);
}
/** Instant ISO d'une heure de Paris, en tenant compte de l'heure d'été. */
function at(day: string, hm: string): string {
  const guess = new Date(`${day}T${hm}:00Z`);
  const paris = new Date(guess.toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  const utc = new Date(guess.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(guess.getTime() - (paris.getTime() - utc.getTime())).toISOString();
}

test("accueil « Aujourd'hui » : frise de la journée, mouvements et à faire", async ({ page }) => {
  await ownerWithAgency(page, `accueil-${run}@agence-e2e.fr`, "Location Bastille");
  const api = page.request;
  await expect(
    await api.put("/api/bookings/settings", {
      data: {
        handoverAgency: true,
        handoverDelivery: true,
        handoverSelfService: true,
        deliveryFeeCents: 2500,
      },
    }),
  ).toBeOK();

  const fleet = [
    ["GH-482-KL", "Peugeot", "208", "city", "Blanc nacré"],
    ["AB-123-CD", "Renault", "Clio", "compact", "Bleu nuit"],
    ["FT-905-AA", "Tesla", "Model 3", "sedan", "Noir"],
    ["EK-217-TB", "Peugeot", "3008", "suv", "Gris anthracite"],
    ["HB-330-ZD", "Toyota", "Yaris", "city", "Rouge"],
    ["CL-778-QP", "Renault", "Trafic", "van", "Blanc"],
  ] as const;
  const ids: string[] = [];
  for (const [registration, make, model, category, color] of fleet) {
    const res = await api.post("/api/fleet/vehicles", {
      data: { registration, make, model, category, color },
    });
    expect(res.ok()).toBe(true);
    ids.push((await res.json()).id);
  }
  const people: string[] = [];
  for (const [firstName, lastName] of [
    ["Léa", "Durand"],
    ["Hugo", "Martin"],
    ["Inès", "Moreau"],
    ["Karim", "Benali"],
    ["Sophie", "Laurent"],
    ["Thomas", "Bernard"],
  ]) {
    const res = await api.post("/api/customers", { data: { firstName, lastName } });
    people.push((await res.json()).id);
  }

  const today = parisDay();
  const book = async (
    v: number,
    c: number,
    start: string,
    end: string,
    extra: Record<string, unknown> = {},
  ) => {
    const res = await api.post("/api/bookings", {
      data: {
        vehicleId: ids[v],
        customerId: people[c],
        startsAt: start,
        endsAt: end,
        rentalPriceCents: 18600,
        ...extra,
      },
    });
    expect(res.ok(), await res.text()).toBe(true);
  };
  // Retours du jour (locations commencées avant), départs du jour, et un départ demain.
  await book(1, 0, at(parisDay(-3), "10:00"), at(today, "08:30"));
  await book(2, 4, at(parisDay(-2), "09:00"), at(today, "18:00"));
  await book(0, 1, at(today, "09:15"), at(parisDay(3), "18:00"));
  await book(4, 2, at(today, "11:00"), at(parisDay(2), "11:00"), {
    handoverMode: "delivery",
    deliveryAddress: "14 rue Oberkampf, Paris",
  });
  await book(5, 3, at(today, "14:30"), at(parisDay(4), "10:00"), { handoverMode: "self_service" });
  await book(1, 5, at(parisDay(1), "09:00"), at(parisDay(4), "18:00"));
  await expect(
    await api.post("/api/availability/blocks", {
      data: {
        vehicleId: ids[3],
        kind: "maintenance",
        startsAt: at(today, "07:30"),
        endsAt: at(parisDay(1), "12:00"),
        note: "Vidange",
      },
    }),
  ).toBeOK();

  // Horloge du navigateur à 10 h 20 (heure de Paris) : le trait « maintenant » est dans la frise.
  await page.clock.setFixedTime(new Date(at(today, "10:20")));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("/pro");
  await expect(page.getByText("prochain : départ à 11:00")).toBeVisible();
  const frise = page.getByRole("list", { name: "Frise de la journée" });
  await expect(frise.getByRole("listitem")).toHaveCount(5);
  await expect(page.getByText("5 mouvements")).toBeVisible();
  const todo = page.getByRole("list", { name: "À faire" });
  await expect(todo.getByText("Livraison chez le client")).toBeVisible();
  await expect(todo.getByText("Clés à déposer dans la boîte")).toBeVisible();
  await expect(todo.getByText("Entretien")).toBeVisible();
  await expect(todo.getByText("1 véhicule à préparer pour demain")).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Mouvements du jour" }).getByRole("listitem"),
  ).toHaveCount(5);
  await snap(page, "10-accueil-aujourdhui");

  // Flotte en galerie : état, bande des 14 jours et prochaine échéance de chaque voiture.
  await page.goto("/pro/flotte");
  const cards = page.getByRole("list", { name: "Véhicules" });
  await expect(cards.getByRole("listitem")).toHaveCount(6);
  await expect(cards.getByText("Entretien", { exact: true })).toBeVisible();
  await expect(cards.getByText(/j occupés? sur 14/).first()).toBeVisible();
  await snap(page, "26-flotte-galerie");

  // Planning : pastilles avec initiales, détail au survol.
  await page.goto("/pro/planning");
  const booking = page.getByRole("link", { name: /Inès Moreau, Livraison à domicile/ });
  await booking.hover();
  const tip = page.getByRole("tooltip");
  await expect(tip.getByText("Toyota Yaris")).toBeVisible();
  await expect(tip.getByText("Livraison à domicile")).toBeVisible();
  await snap(page, "55-planning-survol");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pro");
  await expect(page.getByText("5 mouvements")).toBeVisible();
  await snap(page, "11-accueil-mobile");
  await page.goto("/pro/flotte");
  await expect(cards.getByRole("listitem")).toHaveCount(6);
  await snap(page, "27-flotte-galerie-mobile");
});
