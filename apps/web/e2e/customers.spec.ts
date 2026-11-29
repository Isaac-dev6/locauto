import { expect, test } from "@playwright/test";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

test("fiche client : ajout, recherche, modification, archivage et effacement", async ({ page }) => {
  await ownerWithAgency(page, `clients-${run}@agence-e2e.fr`, "Location Bastille");

  await page.goto("/pro");
  await page.getByRole("link", { name: "Clients", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Clients" })).toBeVisible();
  await expect(page.getByText("Aucun client pour l'instant")).toBeVisible();

  await page.getByRole("link", { name: "Ajouter un client" }).click();
  await expect(page.getByRole("heading", { name: "Ajouter un client" })).toBeVisible();
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await expect(page.getByText("Indiquez le prénom.")).toBeVisible();

  await page.getByLabel("Prénom").fill("Léa");
  await page.getByLabel("Nom", { exact: true }).fill("Durand");
  await page.getByLabel("Date de naissance (facultatif)").fill("1990-04-12");
  await page.getByLabel("E-mail (facultatif)").fill("pas-un-email");
  await page.getByLabel("Téléphone (facultatif)").fill("06 12 34 56 78");
  await page.getByLabel("Code postal").fill("69002");
  await page.getByLabel("Ville").fill("Lyon");
  await page.getByLabel("Numéro (facultatif)").fill("12AB34567");
  await page.getByLabel("Date d'obtention").fill("2009-06-01");
  await page.getByLabel("Pays de délivrance").fill("FR");
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  // Erreur du serveur affichée sous le champ concerné.
  await expect(page.getByText("Adresse e-mail invalide.")).toBeVisible();
  await page.getByLabel("E-mail (facultatif)").fill("lea.durand@exemple.fr");
  await snap(page, "30-ajout-client");
  await page.getByRole("button", { name: "Ajouter le client" }).click();

  await expect(page.getByRole("heading", { name: "Léa Durand" })).toBeVisible();
  await expect(page.getByText("06 12 34 56 78")).toBeVisible();
  await expect(page.getByText(/12 avril 1990 \(\d+ ans\)/)).toBeVisible();
  await expect(page.getByText("69002 Lyon")).toBeVisible();
  await snap(page, "31-fiche-client");

  // Deuxième client, puis recherche.
  await page.goto("/pro/clients/nouveau");
  await page.getByLabel("Prénom").fill("Karim");
  await page.getByLabel("Nom", { exact: true }).fill("Benali");
  await page.getByLabel("Entreprise (facultatif)").fill("Transports Rhône");
  await page.getByRole("button", { name: "Ajouter le client" }).click();
  await expect(page.getByRole("heading", { name: "Karim Benali" })).toBeVisible();

  await page.getByRole("link", { name: "← Clients" }).click();
  const list = page.getByRole("list", { name: "Clients" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await snap(page, "32-clients");
  await page.getByLabel("Rechercher un client").fill("rhône");
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(list.getByText("Karim Benali")).toBeVisible();
  await page.getByLabel("Rechercher un client").fill("06 12");
  await expect(list.getByText("Léa Durand")).toBeVisible();
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await page.getByLabel("Rechercher un client").fill("personne");
  await expect(page.getByText("Aucun client ne correspond à cette recherche")).toBeVisible();
  await page.getByLabel("Rechercher un client").fill("");

  // Modification, archivage.
  await list.getByText("Léa Durand").click();
  await expect(page.getByRole("heading", { name: "Léa Durand" })).toBeVisible();
  await page.getByRole("button", { name: "Modifier" }).click();
  await page.getByLabel("Ville").fill("Villeurbanne");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Modifications enregistrées.")).toBeVisible();
  await expect(page.getByText("69002 Villeurbanne")).toBeVisible();

  await page.getByRole("button", { name: "Archiver" }).click();
  await expect(page.getByText("Le client a été archivé.")).toBeVisible();
  await expect(page.getByText("Archivé", { exact: true })).toBeVisible();

  // Effacement définitif, avec confirmation.
  await page.getByRole("button", { name: "Effacer les données" }).click();
  await page.getByRole("button", { name: "Effacer définitivement" }).click();
  await expect(page).toHaveURL(/\/pro\/clients$/);
  await expect(page.getByRole("list", { name: "Clients" }).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("tab", { name: "Archivés" }).click();
  await expect(page.getByText("Aucun client archivé")).toBeVisible();
});
