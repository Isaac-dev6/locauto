import { rm } from "node:fs/promises";
import { OUTBOX_FILE } from "../playwright.config";

export default async function globalSetup() {
  await rm(OUTBOX_FILE, { force: true });
}
