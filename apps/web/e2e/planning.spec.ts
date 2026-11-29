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
  await expect(page.getByLabel("Véhicule libre sur la période")).toHaveValue(ids[1]!);
  await expect(page.getByLabel("Départ")).toHaveValue(/T09:00$/);

  // Navigation entre semaines.
  await page.goto("/pro/planning");
  const range = page.getByText(/\d+ .* \d{4}$/).first();
  const before = await range.textContent();
  await page.getByRole("button", { name: "Semaine suivante →" }).click();
  await expect(range).not.toHaveText(before!);
  await page.getByRole("button", { name: "Aujourd'hui" }).click();
  await expect(range).toHaveText(before!);
});
