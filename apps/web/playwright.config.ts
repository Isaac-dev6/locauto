import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

/**
 * Tests de bout en bout : la vraie API (build), le vrai site (build) et un vrai PostgreSQL.
 * Aucun e-mail n'est envoyé : l'API écrit les messages dans un fichier « boîte d'envoi »
 * (MAIL_OUTBOX_FILE) que les tests lisent pour suivre les liens de confirmation.
 *
 * Ports 3000/4000 : le relais `/api/*` de Next.js est figé au build (variable API_URL).
 */
export const OUTBOX_FILE = fileURLToPath(new URL("./e2e/.outbox.jsonl", import.meta.url));
export const DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://locauto:locauto@localhost:5432/locauto_test";
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://localhost:3000",
    locale: "fr-FR",
    timezoneId: "Europe/Paris",
    trace: "off",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    {
      name: "chromium",
      // Captures d'écran (SCREENSHOT_DIR) en haute densité, tests ordinaires en densité 1.
      use: { ...devices["Desktop Chrome"], deviceScaleFactor: process.env.SCREENSHOT_DIR ? 2 : 1 },
    },
  ],
  webServer: [
    {
      command: "pnpm --filter @locauto/db migrate && node ../api/dist/main.js",
      url: "http://localhost:4000/health",
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        DATABASE_URL,
        API_PORT: "4000",
        NODE_ENV: "test",
        WEB_ORIGIN: "http://localhost:3000",
        MAIL_PROVIDER: "console",
        MAIL_OUTBOX_FILE: OUTBOX_FILE,
      },
    },
    {
      command: "pnpm exec next start --port 3000",
      url: "http://localhost:3000",
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
