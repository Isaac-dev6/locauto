import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import { DATABASE_URL } from "../playwright.config";
import { ownerWithAgency } from "./flows";
import { snap } from "./snap";

const run = Date.now().toString(36);

/** Donne l'accès admin comme en production : par la ligne de commande, jamais depuis le site. */
function grantAdmin(email: string) {
  execFileSync("pnpm", ["--silent", "--filter", "@locauto/db", "admin", "grant", email], {
    env: { ...process.env, DATABASE_URL },
    stdio: "pipe",
  });
}

test("administration : suivre une agence, la suspendre puis la réactiver", async ({
  browser,
  page,
}) => {
  const agencyName = `Location Bellecour ${run}`;
  const ownerEmail = `proprio-${run}@agence-e2e.fr`;
  await ownerWithAgency(page, ownerEmail, agencyName);
  expect(
    (
      await page.request.post("/api/fleet/vehicles", {
        data: { registration: "AB-123-CD", make: "Renault", model: "Clio" },
      })
    ).ok(),
  ).toBe(true);

  // Un membre d'agence n'a pas accès à l'administration.
  await page.goto("/admin");
  await expect(page.getByText("Cette page est réservée à l'équipe Locauto.")).toBeVisible();

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  const adminEmail = `equipe-${run}@locauto-e2e.fr`;
  await ownerWithAgency(admin, adminEmail, `Agence de l'équipe ${run}`);
  grantAdmin(adminEmail);

  // Le lien « Administration » apparaît dans l'espace pro de l'équipe Locauto.
  await admin.goto("/pro");
  await admin.getByRole("link", { name: "Administration" }).click();
  await expect(admin.getByRole("heading", { name: "Agences" })).toBeVisible();
  await admin.getByRole("searchbox", { name: "Rechercher une agence" }).fill(run);
  const row = admin.getByRole("list", { name: "Organisations" }).getByRole("link", {
    name: new RegExp(agencyName),
  });
  await expect(row).toContainText(ownerEmail);
  await snap(admin, "60-admin-agences");

  await row.click();
  await expect(admin.getByRole("heading", { name: agencyName })).toBeVisible();
  await expect(admin.getByText("Véhicules en service")).toBeVisible();
  await expect(admin.getByRole("list", { name: "Membres" })).toContainText(ownerEmail);

  // Suspension : motif obligatoire.
  await admin.getByRole("button", { name: "Suspendre" }).click();
  await admin.getByRole("button", { name: "Confirmer la suspension" }).click();
  await expect(admin.getByText("Indiquez le motif de la suspension.")).toBeVisible();
  await admin.getByLabel("Motif de la suspension").fill("Abonnement impayé");
  await admin.getByRole("button", { name: "Confirmer la suspension" }).click();
  await expect(admin.getByText("Organisation suspendue")).toBeVisible();
  await expect(admin.getByRole("list", { name: "Historique des suspensions" })).toContainText(
    "Abonnement impayé",
  );
  await snap(admin, "61-admin-agence-suspendue");

  // Le propriétaire de l'agence perd l'accès à l'espace pro, sans voir le motif interne.
  await page.goto("/pro/flotte");
  await expect(page.getByRole("heading", { name: "Accès suspendu" })).toBeVisible();
  await expect(page.getByText("Abonnement impayé")).toHaveCount(0);
  await snap(page, "62-espace-pro-suspendu");

  // Réactivation : l'accès revient tel quel.
  await admin.getByRole("button", { name: "Réactiver" }).click();
  await admin.getByRole("button", { name: "Confirmer la réactivation" }).click();
  await expect(admin.getByText("Organisation réactivée")).toBeVisible();
  await page.goto("/pro/flotte");
  await expect(page.getByRole("heading", { name: "Flotte" })).toBeVisible();
  await expect(page.getByText("Renault Clio").first()).toBeVisible();

  await adminContext.close();
});
