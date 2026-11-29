import { expect, test, type Page } from "@playwright/test";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

/** Valeur d'un champ datetime-local à J+n, à l'heure donnée. */
function local(days: number, hour: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(hour)}:00`;
}

async function seed(page: Page) {
  const api = page.request;
  for (const [registration, model] of [
    ["AB-123-CD", "Clio"],
    ["EF-456-GH", "Captur"],
  ]) {
    await expect(
      await api.post("/api/fleet/vehicles", { data: { registration, make: "Renault", model } }),
    ).toBeOK();
  }
  await expect(
    await api.post("/api/customers", {
      data: { firstName: "Léa", lastName: "Durand", phone: "0612345678" },
    }),
  ).toBeOK();
}

test("réservation : réglages, création avec livraison, conflit évité, annulation", async ({
  page,
}) => {
  await ownerWithAgency(page, `resa-${run}@agence-e2e.fr`, "Location Bastille");
  await seed(page);

  // Réglages : l'agence propose aussi la livraison, avec 25 € de frais.
  await page.goto("/pro");
  await page.getByRole("link", { name: "Réglages", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Réglages" })).toBeVisible();
  await page.getByLabel(/Livraison à domicile/).check();
  await page.getByLabel(/Remise autonome/).check();
  await page.getByLabel("Frais de livraison par défaut (€ TTC)").fill("25");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Réglages enregistrés.")).toBeVisible();

  // Nouvelle réservation avec livraison.
  await page.getByRole("link", { name: "Réservations", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Réservations" })).toBeVisible();
  await expect(page.getByText("Aucune réservation à venir")).toBeVisible();
  await page.getByRole("link", { name: "Nouvelle réservation" }).click();
  await expect(page.getByRole("heading", { name: "Nouvelle réservation" })).toBeVisible();

  // Étape 1 : dates. Le récapitulatif suit chaque choix.
  const summary = page.getByRole("complementary", { name: "Récapitulatif" });
  const next = () => page.getByRole("button", { name: "Continuer" }).click();
  await page.getByLabel("Départ").fill(local(3, 9));
  await page.getByLabel("Retour").fill(local(6, 18));
  await expect(page.getByText("2 véhicules libres sur ces dates.")).toBeVisible();
  await expect(summary.getByText("3 jours et 9 h")).toBeVisible();
  await next();

  // Étape 2 : véhicule, en cartes. Impossible d'avancer sans en choisir un.
  await expect(page.getByRole("heading", { name: "Quelle voiture ?" })).toBeVisible();
  await expect(page.getByRole("radio")).toHaveCount(2);
  await next();
  await expect(page.getByText("Choisissez un véhicule libre sur cette période.")).toBeVisible();
  await page.getByRole("radio", { name: "Renault Clio, AB-123-CD" }).check({ force: true });
  await expect(summary.getByText("Renault Clio")).toBeVisible();
  await next();

  // Étape 3 : client, recherché par son nom.
  await expect(page.getByRole("heading", { name: "Pour quel client ?" })).toBeVisible();
  await page.getByLabel("Rechercher un client").fill("durand");
  await page.getByRole("radio", { name: /Léa Durand/ }).check();
  await expect(summary.getByText("Léa Durand")).toBeVisible();
  await next();

  // Étape 4 : remise et prix.
  await page.getByLabel(/Livraison à domicile/).check();
  await expect(page.getByLabel("Frais de livraison (€)")).toHaveValue("25,00");
  await page.getByRole("button", { name: "Enregistrer la réservation" }).click();
  await expect(page.getByText("Indiquez l'adresse de livraison.")).toBeVisible();
  await expect(page.getByText(/Indiquez le prix en euros/)).toBeVisible();

  await page.getByLabel("Adresse de livraison").fill("12 rue des Lilas, 69003 Lyon");
  await page.getByLabel("Prix de la location (€ TTC)").fill("180");
  await expect(summary.getByTestId("total")).toHaveText("205,00 €");
  await page.getByLabel("Notes internes (facultatif)").fill("Siège bébé");
  await snap(page, "40-nouvelle-reservation");
  await page.getByRole("button", { name: "Enregistrer la réservation" }).click();

  await expect(page.getByText("Réservation enregistrée")).toBeVisible();
  const reference = (await page.getByTestId("booking-reference").textContent())!.trim();
  expect(reference).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  await expect(page.getByRole("heading", { name: `Réservation ${reference}` })).toBeVisible();
  await expect(page.getByText("12 rue des Lilas, 69003 Lyon")).toBeVisible();
  await expect(page.getByText("205,00 €")).toBeVisible();
  await snap(page, "41-fiche-reservation");

  // Sur une période qui chevauche, la Clio n'est plus proposée.
  await page.goto("/pro/reservations/nouvelle");
  await page.getByLabel("Départ").fill(local(5, 9));
  await page.getByLabel("Retour").fill(local(7, 9));
  await expect(page.getByText("1 véhicule libre sur ces dates.")).toBeVisible();
  await page.getByRole("button", { name: "Continuer" }).click();
  await expect(page.getByRole("radio")).toHaveCount(1);
  await expect(page.getByRole("radio", { name: "Renault Captur, EF-456-GH" })).toBeAttached();

  // La fiche véhicule montre l'occupation, et un entretien se bloque en deux clics.
  await page.goto("/pro/flotte");
  await page.getByText("AB-123-CD").first().click();
  await expect(page.getByRole("heading", { name: "Renault Clio" })).toBeVisible();
  const occupations = page.getByRole("list", { name: "Occupations à venir" });
  await expect(occupations.getByText(reference)).toBeVisible();
  await page.getByRole("button", { name: "Bloquer une période" }).click();
  await page.getByLabel("Précision (facultatif)").fill("Vidange");
  await page.getByLabel("Début").fill(local(4, 8));
  await page.getByLabel("Fin").fill(local(4, 12));
  await page.getByRole("button", { name: "Bloquer la période" }).click();
  await expect(page.getByText(/Déjà occupé sur cette période \(la réservation/)).toBeVisible();
  await page.getByLabel("Début").fill(local(10, 8));
  await page.getByLabel("Fin").fill(local(10, 12));
  await page.getByRole("button", { name: "Bloquer la période" }).click();
  await expect(occupations.getByText("Vidange")).toBeVisible();
  await snap(page, "42-disponibilites-vehicule");

  // Liste, puis annulation.
  await page.goto("/pro/reservations");
  const list = page.getByRole("list", { name: "Réservations" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await snap(page, "43-reservations");
  await list.getByText(reference).click();
  await expect(page.getByRole("heading", { name: `Réservation ${reference}` })).toBeVisible();
  await page.getByRole("button", { name: "Annuler la réservation" }).click();
  await page.getByLabel("Motif (facultatif)").fill("Client empêché");
  await page.getByRole("button", { name: "Confirmer l'annulation" }).click();
  await expect(page.getByText("Réservation annulée")).toBeVisible();
  await expect(page.getByText("Client empêché")).toBeVisible();
  await expect(page.getByRole("button", { name: "Modifier" })).toHaveCount(0);

  await page.goto("/pro/reservations");
  await expect(page.getByText("Aucune réservation à venir")).toBeVisible();
  await page.getByRole("tab", { name: "Annulées" }).click();
  await expect(page.getByRole("list", { name: "Réservations" }).getByText(reference)).toBeVisible();
});
