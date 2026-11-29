import { expect, test } from "@playwright/test";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

test("une gérante ajoute, modifie, retire puis remet en service un véhicule", async ({ page }) => {
  await ownerWithAgency(page, `flotte-${run}@agence-e2e.fr`, "Location Bastille");

  await page.goto("/pro");
  await expect(
    page.getByRole("list", { name: "À faire" }).getByText("Ajouter votre premier véhicule"),
  ).toBeVisible();
  await page.getByRole("link", { name: "Flotte", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Flotte" })).toBeVisible();
  await expect(page.getByText("Aucun véhicule en service")).toBeVisible();
  await snap(page, "20-flotte-vide");

  await page.getByRole("link", { name: "Ajouter un véhicule" }).first().click();
  await expect(page.getByRole("heading", { name: "Ajouter un véhicule" })).toBeVisible();

  // Erreurs de saisie avant tout appel au serveur.
  await page.getByRole("button", { name: "Ajouter le véhicule" }).click();
  await expect(page.getByText("Indiquez l'immatriculation.")).toBeVisible();
  await expect(page.getByText("Indiquez la marque.")).toBeVisible();

  await page.getByLabel("Immatriculation").fill("ab 123 cd");
  await page.getByLabel("Marque").fill("Renault");
  await page.getByLabel("Modèle").fill("Clio");
  await page.getByLabel("Catégorie").selectOption("city");
  await page.getByLabel("Énergie").selectOption("hybrid");
  await page.getByLabel("Boîte de vitesses").selectOption("automatic");
  await page.getByLabel("Année (facultatif)").fill("2023");
  await page.getByLabel("Kilométrage (facultatif)").fill("18 500");
  await page.getByLabel("Couleur (facultatif)").fill("Rouge flamme");
  // Erreur renvoyée par le serveur, affichée sous le bon champ.
  await page.getByLabel("Numéro VIN (facultatif)").fill("TROPCOURT");
  await page.getByRole("button", { name: "Ajouter le véhicule" }).click();
  await expect(page.getByText("Le numéro VIN contient 17 caractères")).toBeVisible();
  await page.getByLabel("Numéro VIN (facultatif)").fill("");
  await snap(page, "21-ajout-vehicule");
  await page.getByRole("button", { name: "Ajouter le véhicule" }).click();

  await expect(page.getByRole("heading", { name: "Renault Clio" })).toBeVisible();
  await expect(page.getByText("AB-123-CD")).toBeVisible();
  await expect(page.getByText("En service", { exact: true })).toBeVisible();
  await expect(page.getByText("18 500 km")).toBeVisible();
  await expect(page.getByText("Hybride", { exact: true })).toBeVisible();
  await snap(page, "22-fiche-vehicule");

  // Une immatriculation déjà présente est refusée.
  await page.goto("/pro/flotte/nouveau");
  await page.getByLabel("Immatriculation").fill("AB-123-CD");
  await page.getByLabel("Marque").fill("Peugeot");
  await page.getByLabel("Modèle").fill("208");
  await page.getByRole("button", { name: "Ajouter le véhicule" }).click();
  await expect(page.getByText("Immatriculation déjà présente dans la flotte.")).toBeVisible();
  await page.getByLabel("Immatriculation").fill("GH-456-JK");
  await page.getByRole("button", { name: "Ajouter le véhicule" }).click();
  await expect(page.getByRole("heading", { name: "Peugeot 208" })).toBeVisible();

  await page.getByRole("link", { name: "← Flotte" }).click();
  // Vue en cartes par défaut : silhouette, état du jour et prochaine échéance réels.
  const cards = page.getByRole("list", { name: "Véhicules" });
  await expect(cards.getByRole("listitem")).toHaveCount(2);
  await expect(cards.getByRole("img", { name: "Silhouette citadine" })).toBeVisible();
  await expect(cards.getByText("Disponible")).toHaveCount(2);
  await expect(cards.getByText("Aucune réservation")).toHaveCount(2);
  await expect(page.getByText("2 véhicules en service · 2 disponibles maintenant")).toBeVisible();
  await snap(page, "23-flotte");

  // Recherche par immatriculation, tirets ou non.
  await page.getByLabel("Rechercher un véhicule").fill("gh456");
  await expect(cards.getByRole("listitem")).toHaveCount(1);
  await expect(cards.getByText("Peugeot 208")).toBeVisible();
  await page.getByLabel("Rechercher un véhicule").fill("");

  // Vue en liste.
  await page.getByRole("button", { name: "Liste" }).click();
  const table = page.getByRole("table", { name: "Véhicules" });
  await expect(table.getByRole("row")).toHaveCount(3);
  await snap(page, "23b-flotte-liste");
  await page.getByRole("button", { name: "Cartes" }).click();

  // Sur téléphone : onglets en bas et menu complet.
  await page.setViewportSize({ width: 390, height: 844 });
  const tabs = page.getByRole("navigation", { name: "Rubriques principales" });
  await expect(tabs.getByRole("link", { name: "Flotte" })).toHaveAttribute("aria-current", "page");
  await snap(page, "24-flotte-mobile");
  await page.getByRole("button", { name: "Ouvrir le menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu.getByRole("link", { name: "Équipe" })).toBeVisible();
  await snap(page, "25-menu-mobile");
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 720 });

  // Modification.
  await cards.getByRole("link", { name: /AB-123-CD/ }).click();
  await expect(page.getByRole("heading", { name: "Renault Clio" })).toBeVisible();
  await page.getByRole("button", { name: "Modifier" }).click();
  await page.getByLabel("Kilométrage (facultatif)").fill("21000");
  await page.getByLabel("Couleur (facultatif)").fill("Gris");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Modifications enregistrées.")).toBeVisible();
  await expect(page.getByText("21 000 km")).toBeVisible();
  await expect(page.getByText("Gris")).toBeVisible();

  // Retrait avec confirmation, puis remise en service.
  await page.getByRole("button", { name: "Retirer de la flotte" }).click();
  await page.getByRole("button", { name: "Confirmer le retrait" }).click();
  await expect(page.getByText("Le véhicule a été retiré de la flotte.")).toBeVisible();
  await expect(page.getByText(/^Retiré le /)).toBeVisible();

  await page.getByRole("link", { name: "← Flotte" }).click();
  await expect(cards.getByRole("listitem")).toHaveCount(1);
  await page.getByRole("tab", { name: "Retirés" }).click();
  await expect(cards.getByText("Retiré", { exact: true })).toBeVisible();
  await cards.getByRole("link", { name: /AB-123-CD/ }).click();
  await page.getByRole("button", { name: "Remettre en service" }).click();
  await expect(page.getByText("Le véhicule est de nouveau en service.")).toBeVisible();
});
