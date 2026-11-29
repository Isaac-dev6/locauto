import { expect, test, type Page } from "@playwright/test";
import { linkFromLastEmail } from "./outbox";
import { snap } from "./snap";

const PASSWORD = "une phrase de passe solide";
const run = Date.now().toString(36);
const ownerEmail = `gerante-${run}@agence-e2e.fr`;
const agentEmail = `agent-${run}@agence-e2e.fr`;
const agencyName = "Location Bastille";

async function signup(page: Page, firstName: string, lastName: string, email: string) {
  await page.getByLabel("Prénom").fill(firstName);
  await page.getByLabel("Nom", { exact: true }).fill(lastName);
  await page.getByLabel("Adresse e-mail professionnelle").fill(email);
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("heading", { name: "Vérifiez votre boîte mail" })).toBeVisible();
}

async function confirmEmail(page: Page, email: string) {
  await page.goto(await linkFromLastEmail(email, "/verifier-email"));
  await page.getByRole("button", { name: "Confirmer mon adresse" }).click();
  await expect(page.getByRole("heading", { name: "Adresse confirmée" })).toBeVisible();
  await page.getByRole("link", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();
}

async function login(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Se connecter" }).click();
}

test.describe.configure({ mode: "serial" });

test("l'espace pro est réservé aux personnes connectées", async ({ page }) => {
  await page.goto("/pro/equipe");
  await expect(page).toHaveURL(/\/connexion\?next=%2Fpro%2Fequipe$/);
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();
});

test("une gérante crée son compte, son agence, et invite un agent", async ({ page }) => {
  await page.goto("/");
  await snap(page, "01-accueil");
  await page.getByRole("link", { name: "Créer un compte" }).click();
  await expect(page.getByRole("heading", { name: "Créer votre compte" })).toBeVisible();
  await snap(page, "02-inscription");

  // Les erreurs de saisie s'affichent sous les champs, sans appel au serveur.
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page.getByText("Saisissez votre prénom.")).toBeVisible();
  await expect(
    page.getByText("Le mot de passe doit contenir au moins 10 caractères."),
  ).toBeVisible();
  await snap(page, "03-inscription-erreurs");

  await signup(page, "Camille", "Martin", ownerEmail);
  await snap(page, "04-verifiez-boite-mail");

  // Tant que l'adresse n'est pas confirmée, la connexion est refusée avec la possibilité de renvoyer le lien.
  await page.goto("/connexion");
  await login(page, ownerEmail);
  await expect(
    page.getByText("Confirmez votre adresse e-mail avant de vous connecter."),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Renvoyer le lien" })).toBeVisible();

  await confirmEmail(page, ownerEmail);
  await expect(page).toHaveURL(/\/connexion$/);
  await snap(page, "05-connexion");

  // Mauvais mot de passe : message générique.
  await login(page, ownerEmail, "pas le bon mot de passe");
  await expect(page.getByText("E-mail ou mot de passe incorrect.")).toBeVisible();

  await page.getByLabel("Mot de passe", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();

  // Pas encore d'organisation : on arrive directement sur la création d'agence.
  await expect(page).toHaveURL(/\/pro\/creer-agence$/);
  await expect(page.getByRole("heading", { name: "Créer votre agence" })).toBeVisible();
  await page.getByLabel("SIRET (facultatif)").fill("123");
  await page.getByRole("button", { name: "Créer l'agence" }).click();
  await expect(page.getByText("Indiquez le nom de votre agence")).toBeVisible();
  await expect(page.getByText("Le SIRET contient 14 chiffres.")).toBeVisible();

  await page.getByLabel("Nom de l'agence").fill(agencyName);
  await page.getByLabel("Raison sociale (facultatif)").fill("Bastille Mobilité SAS");
  await page.getByLabel("SIRET (facultatif)").fill("123 456 789 00012");
  await snap(page, "06-creer-agence");
  await page.getByRole("button", { name: "Créer l'agence" }).click();

  await expect(page).toHaveURL(/\/pro$/);
  await expect(page.getByRole("heading", { name: "Bonjour Camille" })).toBeVisible();
  await expect(page.getByRole("heading", { name: agencyName })).toBeVisible();
  await expect(page.getByText("123 456 789 00012")).toBeVisible();
  await expect(page.getByText("Propriétaire", { exact: true })).toBeVisible();
  await snap(page, "07-accueil-pro");

  await page.getByRole("link", { name: "Équipe" }).first().click();
  await expect(page).toHaveURL(/\/pro\/equipe$/);
  await expect(page.getByRole("list", { name: "Membres" }).getByText(ownerEmail)).toBeVisible();

  await page.getByLabel("Adresse e-mail").fill(agentEmail);
  await page.getByLabel("Rôle", { exact: true }).selectOption("agent");
  await page.getByRole("button", { name: "Envoyer l'invitation" }).click();
  await expect(page.getByText(`Invitation envoyée à ${agentEmail}.`)).toBeVisible();
  const pending = page.getByRole("list", { name: "Invitations en attente" });
  await expect(pending.getByText(agentEmail)).toBeVisible();
  await snap(page, "08-equipe");
});

test("l'agent invité crée son compte et rejoint l'agence", async ({ page }) => {
  const invitation = await linkFromLastEmail(agentEmail, "/invitation");
  await page.goto(invitation);
  await expect(page.getByRole("heading", { name: "Rejoindre une équipe" })).toBeVisible();
  await snap(page, "09-invitation");
  await page.getByRole("link", { name: "Créer mon compte" }).click();
  await expect(page.getByRole("heading", { name: "Créer votre compte" })).toBeVisible();

  await signup(page, "Yanis", "Benali", agentEmail);
  await confirmEmail(page, agentEmail);

  // Après confirmation, la connexion ramène sur l'invitation.
  await expect(page).toHaveURL(/\/connexion\?next=%2Finvitation/);
  await login(page, agentEmail);
  await expect(page).toHaveURL(/\/invitation\?token=/);
  await page.getByRole("button", { name: "Accepter l'invitation" }).click();

  await expect(page).toHaveURL(/\/pro$/);
  await expect(page.getByRole("heading", { name: agencyName })).toBeVisible();
  await expect(page.getByText("Agent", { exact: true })).toBeVisible();
  // Un agent ne gère pas l'équipe : le lien n'apparaît pas.
  await expect(page.getByRole("link", { name: "Équipe" })).toHaveCount(0);
});

test("la gérante voit l'agent dans l'équipe et peut changer son rôle", async ({ page }) => {
  await page.goto("/connexion?next=/pro/equipe");
  await login(page, ownerEmail);
  await expect(page).toHaveURL(/\/pro\/equipe$/);

  const members = page.getByRole("list", { name: "Membres" });
  await expect(members.getByText(agentEmail)).toBeVisible();
  await expect(page.getByRole("list", { name: "Invitations en attente" })).toHaveCount(0);

  await page.getByLabel("Rôle de Yanis Benali").selectOption("manager");
  await expect(page.getByText("Yanis Benali est maintenant gestionnaire.")).toBeVisible();
  await expect(page.getByLabel("Rôle de Yanis Benali")).toHaveValue("manager");
});

test("mot de passe oublié : lien, nouveau mot de passe, connexion", async ({ page }) => {
  await page.goto("/connexion");
  await page.getByRole("link", { name: "Mot de passe oublié ?" }).click();
  // Navigation côté client : on attend la nouvelle page avant de remplir (sinon on remplit /connexion).
  await expect(page.getByRole("heading", { name: "Mot de passe oublié" })).toBeVisible();
  await page.getByLabel("Adresse e-mail").fill(agentEmail);
  await page.getByRole("button", { name: "Envoyer le lien" }).click();
  await expect(page.getByText("Si un compte existe pour cette adresse")).toBeVisible();

  await page.goto(await linkFromLastEmail(agentEmail, "/nouveau-mot-de-passe"));
  const newPassword = "encore une autre phrase";
  await page.getByLabel("Nouveau mot de passe").fill(newPassword);
  await page.getByLabel("Confirmer le mot de passe").fill("pas pareil du tout");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Les deux mots de passe ne correspondent pas.")).toBeVisible();
  await page.getByLabel("Confirmer le mot de passe").fill(newPassword);
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByRole("heading", { name: "Mot de passe modifié" })).toBeVisible();

  await page.getByRole("link", { name: "Se connecter" }).click();
  await expect(page.getByRole("heading", { name: "Connexion" })).toBeVisible();
  await login(page, agentEmail, newPassword);
  await expect(page).toHaveURL(/\/pro$/);
});
