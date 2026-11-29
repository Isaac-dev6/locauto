import { expect, test, type Page } from "@playwright/test";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

async function seed(page: Page) {
  const api = page.request;
  await expect(
    await api.put("/api/bookings/settings", {
      data: {
        handoverAgency: true,
        handoverDelivery: true,
        handoverSelfService: true,
        deliveryFeeCents: 3000,
      },
    }),
  ).toBeOK();
  for (const [registration, make, model, category, color] of [
    ["AB-123-CD", "Renault", "Clio", "compact", "Bleu nuit"],
    ["GH-482-KL", "Peugeot", "208", "city", "Blanc nacré"],
    ["FT-905-AA", "Tesla", "Model 3", "sedan", "Noir"],
  ]) {
    await expect(
      await api.post("/api/fleet/vehicles", {
        data: { registration, make, model, category, color },
      }),
    ).toBeOK();
  }
  await expect(
    await api.post("/api/customers", {
      data: {
        firstName: "Inès",
        lastName: "Moreau",
        email: "ines.moreau@exemple.fr",
        addressLine: "8 rue Oberkampf",
        postalCode: "75011",
        city: "Paris",
      },
    }),
  ).toBeOK();
}

test("nouvelle réservation pas à pas, avec récapitulatif, puis recherche rapide", async ({
  page,
}) => {
  await ownerWithAgency(page, `etapes-${run}@agence-e2e.fr`, "Location Bastille");
  await seed(page);

  await page.goto("/pro/reservations/nouvelle");
  const steps = page.getByRole("list", { name: "Étapes" });
  const summary = page.getByRole("complementary", { name: "Récapitulatif" });
  const next = () => page.getByRole("button", { name: "Continuer" }).click();
  await expect(steps.getByRole("button", { name: /Dates/ })).toHaveAttribute(
    "aria-current",
    "step",
  );
  // Les étapes suivantes ne s'ouvrent qu'en avançant.
  await expect(steps.getByRole("button", { name: /Client/ })).toBeDisabled();

  // 1. Dates, avec durée rapide.
  await page.getByRole("button", { name: "3 jours" }).click();
  await expect(page.getByRole("button", { name: "3 jours" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(summary.getByText("3 jours", { exact: true })).toBeVisible();
  await expect(page.getByText("3 véhicules libres sur ces dates.")).toBeVisible();
  await snap(page, "42-reservation-dates");
  await next();

  // 2. Véhicule, en cartes.
  await page.getByRole("radio", { name: "Tesla Model 3, FT-905-AA" }).check({ force: true });
  await expect(summary.getByText("Tesla Model 3")).toBeVisible();
  await snap(page, "43-reservation-vehicule");
  await next();

  // 3. Client créé sans quitter la réservation.
  await page.getByRole("button", { name: "Nouveau client" }).click();
  const quick = page.getByRole("group", { name: "Nouveau client" });
  await quick.getByRole("button", { name: "Créer et choisir ce client" }).click();
  await expect(quick.getByText("Indiquez le prénom.")).toBeVisible();
  await quick.getByLabel("Prénom").fill("Hugo");
  await quick.getByLabel("Nom", { exact: true }).fill("Martin");
  await quick.getByLabel("Téléphone (facultatif)").fill("06 11 22 33 44");
  await quick.getByRole("button", { name: "Créer et choisir ce client" }).click();
  await expect(page.getByRole("radio", { name: /Hugo Martin/ })).toBeChecked();
  await expect(summary.getByText("Hugo Martin")).toBeVisible();
  // Finalement, une cliente existante, retrouvée par son prénom sans accent.
  await page.getByLabel("Rechercher un client").fill("ines");
  await page.getByRole("radio", { name: /Inès Moreau/ }).check();
  await expect(summary.getByText("Inès Moreau")).toBeVisible();
  await snap(page, "44-reservation-client");
  await next();

  // 4. Livraison : l'adresse de la fiche client est proposée.
  await page.getByLabel(/Livraison à domicile/).check();
  await expect(page.getByLabel("Adresse de livraison")).toHaveValue("8 rue Oberkampf, 75011 Paris");
  await page.getByLabel("Prix de la location (€ TTC)").fill("240");
  await expect(summary.getByTestId("total")).toHaveText("270,00 €");
  await snap(page, "45-reservation-recapitulatif");

  // Retour à une étape depuis le récapitulatif, puis enregistrement.
  await summary.getByRole("button", { name: "Modifier le client" }).click();
  await expect(page.getByRole("heading", { name: "Pour quel client ?" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Inès Moreau/ })).toBeChecked();
  await steps.getByRole("button", { name: /Remise et prix/ }).click();
  await expect(page.getByLabel("Prix de la location (€ TTC)")).toHaveValue("240");
  await page.getByRole("button", { name: "Enregistrer la réservation" }).click();
  await expect(page.getByText("Réservation enregistrée")).toBeVisible();
  const reference = (await page.getByTestId("booking-reference").textContent())!.trim();
  await expect(page.getByText("8 rue Oberkampf, 75011 Paris")).toBeVisible();

  // Recherche rapide au clavier : un véhicule par son immatriculation.
  await page.goto("/pro");
  await expect(page.getByRole("heading", { name: /Bonjour/ })).toBeVisible();
  await page.keyboard.press("Control+k");
  const palette = page.getByRole("dialog", { name: "Recherche rapide" });
  await expect(palette).toBeVisible();
  const box = palette.getByRole("combobox", { name: "Rechercher dans l'espace pro" });
  await expect(box).toBeFocused();
  await box.fill("ft905");
  await expect(palette.getByRole("option", { name: /Tesla Model 3/ })).toBeVisible();
  await box.press("Enter");
  await expect(page.getByRole("heading", { name: "Tesla Model 3" })).toBeVisible();

  // Une réservation par sa référence, un client par son nom, une page par son nom.
  await page.getByRole("button", { name: "Rechercher" }).first().click();
  await box.fill("moreau");
  await expect(palette.getByRole("group", { name: "Clients" })).toContainText("Inès Moreau");
  await expect(palette.getByRole("group", { name: "Réservations" })).toContainText(reference);
  await snap(page, "46-recherche-rapide", { fullPage: false });
  await box.fill(reference.toLowerCase());
  await palette.getByRole("option", { name: new RegExp(reference) }).click();
  await expect(page.getByRole("heading", { name: `Réservation ${reference}` })).toBeVisible();

  await page.keyboard.press("Control+k");
  await box.fill("plann");
  await box.press("ArrowDown");
  await expect(palette.getByRole("option", { name: "Planning" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await box.press("Escape");
  await expect(palette).toBeHidden();
});

test("sur téléphone, la réservation pas à pas tient dans l'écran", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ownerWithAgency(page, `etapes-mobile-${run}@agence-e2e.fr`, "Location Nation");
  await seed(page);
  await page.goto("/pro/reservations/nouvelle");
  await page.getByRole("button", { name: "Continuer" }).click();
  await page.getByRole("radio", { name: "Renault Clio, AB-123-CD" }).check({ force: true });
  await expect(
    page.getByRole("complementary", { name: "Récapitulatif" }).getByText("Renault Clio"),
  ).toBeVisible();
  await expect(page.locator("body")).toHaveJSProperty("scrollWidth", 390);
  await snap(page, "47-reservation-mobile");

  await page.getByRole("button", { name: "Rechercher" }).click();
  await page.getByRole("combobox", { name: "Rechercher dans l'espace pro" }).fill("clio");
  await expect(page.getByRole("option", { name: /Renault Clio/ })).toBeVisible();
  await snap(page, "48-recherche-mobile", { fullPage: false });
});
