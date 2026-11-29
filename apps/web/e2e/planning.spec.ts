import { expect, test } from "@playwright/test";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

/** Jour calendaire J+n (heure locale du navigateur de test = fuseau de l'agence en CI). */
function day(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

test("planning : occupations visibles, réservation depuis un jour libre", async ({ page }) => {
  await ownerWithAgency(page, `planning-${run}@agence-e2e.fr`, "Location Confluence");
  const api = page.request;
  const ids: string[] = [];
  for (const [registration, model] of [
    ["AB-123-CD", "Clio"],
    ["EF-456-GH", "Captur"],
  ]) {
    const res = await api.post("/api/fleet/vehicles", {
      data: { registration, make: "Renault", model },
    });
    expect(res.ok()).toBe(true);
    ids.push((await res.json()).id);
  }
  const customer = await api.post("/api/customers", {
    data: { firstName: "Léa", lastName: "Durand" },
  });
  const customerId = (await customer.json()).id;
  const booking = await api.post("/api/bookings", {
    data: {
      vehicleId: ids[0],
      customerId,
      startsAt: new Date(`${day(1)}T09:00`).toISOString(),
      endsAt: new Date(`${day(3)}T18:00`).toISOString(),
      rentalPriceCents: 15000,
    },
  });
  expect(booking.ok()).toBe(true);
  const reference = (await booking.json()).reference as string;
  expect(
    (
      await api.post("/api/availability/blocks", {
        data: {
          vehicleId: ids[1],
          kind: "maintenance",
          startsAt: new Date(`${day(2)}T08:00`).toISOString(),
          endsAt: new Date(`${day(2)}T17:00`).toISOString(),
          note: "Vidange",
        },
      })
    ).ok(),
  ).toBe(true);

  await page.goto("/pro");
  // La réservation de demain apparaît dans « À faire ».
  await expect(
    page.getByRole("list", { name: "À faire" }).getByText("1 véhicule à préparer pour demain"),
  ).toBeVisible();
  await page.getByRole("link", { name: "Planning", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Planning" })).toBeVisible();
  const grid = page.getByRole("grid", { name: "Planning des véhicules" });
  await expect(
    grid.getByRole("link", { name: new RegExp(`Réservation ${reference}, Léa Durand`) }),
  ).toBeVisible();
  await expect(grid.getByLabel(/Entretien \(Vidange\)/)).toBeVisible();
  await snap(page, "50-planning");

  // La réservation ouvre sa fiche.
  await grid.getByRole("link", { name: new RegExp(`Réservation ${reference}`) }).click();
  await expect(page.getByRole("heading", { name: `Réservation ${reference}` })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("heading", { name: "Planning" })).toBeVisible();

  // Un jour libre de la Captur ouvre une réservation préremplie.
  await grid
    .getByRole("link", { name: new RegExp(`^Réserver Renault Captur à partir du`) })
    .nth(5)
    .click();
  await expect(page.getByRole("heading", { name: "Nouvelle réservation" })).toBeVisible();
  await expect(page.getByLabel("Départ")).toHaveValue(/T09:00$/);
  await expect(
    page.getByRole("complementary", { name: "Récapitulatif" }).getByText("Renault Captur"),
  ).toBeVisible();

  // La flotte affiche les échéances réelles de chaque véhicule.
  await page.goto("/pro/flotte");
  const cards = page.getByRole("list", { name: "Véhicules" });
  const clio = cards.getByRole("listitem").filter({ hasText: "Renault Clio" });
  await expect(clio.getByText("Prochain départ")).toBeVisible();
  const captur = cards.getByRole("listitem").filter({ hasText: "Renault Captur" });
  await expect(captur.getByText("Prochaine immobilisation")).toBeVisible();
  await snap(page, "52-flotte-echeances");

  // La fiche montre les 30 prochains jours.
  await clio.getByRole("link").click();
  await expect(page.getByText("3 jours réservés sur 30")).toBeVisible();
  await snap(page, "53-fiche-vehicule-occupation");

  // Navigation entre semaines.
  await page.goto("/pro/planning");
  const range = page.getByText(/\d+ .* \d{4}$/).first();
  const before = await range.textContent();
  await expect(page.getByTestId("maintenant").first()).toBeVisible();
  await page.getByRole("button", { name: "Semaine suivante" }).click();
  await expect(range).not.toHaveText(before!);
  await expect(page.getByTestId("maintenant")).toHaveCount(0);
  await page.getByRole("button", { name: "Aujourd'hui" }).click();
  await expect(range).toHaveText(before!);

  // Vue mois : le mois civil en cours, avec la réservation.
  await page.getByRole("button", { name: "Mois", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mois", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const month = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(
    new Date(),
  );
  await expect(page.getByText(new RegExp(`^${month}$`, "i"))).toBeVisible();
  await snap(page, "54-planning-mois");
});

test("tableau de bord : départs, retours et indicateurs réels", async ({ page }) => {
  await ownerWithAgency(page, `tdb-${run}@agence-e2e.fr`, "Location Part-Dieu");
  const api = page.request;
  const vehicle = await api.post("/api/fleet/vehicles", {
    data: { registration: "AB-123-CD", make: "Peugeot", model: "208" },
  });
  const customer = await api.post("/api/customers", {
    data: { firstName: "Hugo", lastName: "Martin" },
  });
  await page.goto("/pro");
  await expect(page.getByText("Aucun départ ni retour prévu aujourd'hui")).toBeVisible();
  await expect(page.getByText("0 / 1")).toBeVisible();

  // Départ dans une minute (donc aujourd'hui, sauf dans la dernière minute avant minuit), retour dans 48 h.
  const startsAt = new Date(Date.now() + 60_000);
  const booking = await api.post("/api/bookings", {
    data: {
      vehicleId: (await vehicle.json()).id,
      customerId: (await customer.json()).id,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 48 * 3_600_000).toISOString(),
      rentalPriceCents: 12000,
    },
  });
  expect(booking.ok()).toBe(true);
  const reference = (await booking.json()).reference as string;

  await page.reload();
  const departures = page.getByRole("list", { name: "Mouvements du jour" });
  await expect(departures.getByText("Hugo Martin")).toBeVisible();
  await expect(departures.getByText(new RegExp(reference))).toBeVisible();
  await expect(departures.getByText("Départ", { exact: true })).toBeVisible();
  await expect(page.getByText("1 départ et 0 retour, dans l'ordre de la journée")).toBeVisible();
  await expect(page.getByText(/1 réservation au départ ce mois-ci|0 réservation/)).toBeVisible();
  await snap(page, "51-tableau-de-bord");
  await departures.getByText("Hugo Martin").click();
  await expect(page.getByRole("heading", { name: `Réservation ${reference}` })).toBeVisible();
});
