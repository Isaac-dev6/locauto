import { readFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { OUTBOX_FILE } from "../playwright.config";

interface OutboxMessage {
  to: string;
  subject: string;
  text: string;
}

async function read(): Promise<OutboxMessage[]> {
  try {
    const raw = await readFile(OUTBOX_FILE, "utf8");
    return raw
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as OutboxMessage);
  } catch {
    return [];
  }
}

/** Attend le dernier e-mail adressé à `to` et renvoie le premier lien vers le site qu'il contient. */
export async function linkFromLastEmail(to: string, path: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const messages = (await read()).filter((m) => m.to === to);
        const last = messages.at(-1);
        link = last?.text.match(new RegExp(`https?://[^\\s]+${path}\\?token=[^\\s]+`))?.[0];
        return link;
      },
      { message: `e-mail vers ${to} contenant ${path}`, timeout: 10_000 },
    )
    .toBeTruthy();
  const url = new URL(link!);
  return `${url.pathname}${url.search}`;
}
