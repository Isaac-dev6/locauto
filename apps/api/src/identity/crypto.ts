import { createHash, randomBytes } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";

/** Jeton aléatoire de 256 bits, transmissible dans une URL ou un cookie. */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Hachage stocké en base à la place du jeton lui-même. */
export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Argon2id avec les paramètres recommandés par l'OWASP (19 Mio, 2 itérations). */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** Hachage factice : vérifié quand l'e-mail est inconnu, pour que la réponse prenne le même temps. */
let dummyHash: Promise<string> | undefined;
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(randomToken());
  return dummyHash;
}
