import { expect, type Page } from "@playwright/test";
import { linkFromLastEmail } from "./outbox";

export const PASSWORD = "une phrase de passe solide";

/**
 * Prépare un compte confirmé, connecté, avec sa propre agence, en passant par l'API
 * (même domaine que le site : le cookie de session est posé dans le navigateur de test).
 */
export async function ownerWithAgency(page: Page, email: string, agencyName: string) {
  const api = page.request;
  await expect(
    await api.post("/api/auth/signup", {
      data: { email, password: PASSWORD, firstName: "Camille", lastName: "Martin" },
    }),
  ).toBeOK();
  const link = await linkFromLastEmail(email, "/verifier-email");
  const token = new URL(link, "http://localhost").searchParams.get("token");
  await expect(await api.post("/api/auth/verify-email", { data: { token } })).toBeOK();
  await expect(await api.post("/api/auth/login", { data: { email, password: PASSWORD } })).toBeOK();
  await expect(
    await api.post("/api/organizations", { data: { type: "agency", name: agencyName } }),
  ).toBeOK();
}
