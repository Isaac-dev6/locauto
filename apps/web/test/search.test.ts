import { describe, expect, it } from "vitest";
import { matches, normalize } from "../lib/search";

describe("recherche rapide", () => {
  it("ignore accents et majuscules", () => {
    expect(normalize("  Réglages ")).toBe("reglages");
    expect(matches("reglag", "Réglages")).toBe(true);
  });

  it("exige chaque mot saisi, dans n'importe quel champ", () => {
    expect(matches("clio bleu", "Renault Clio", "Bleu nuit")).toBe(true);
    expect(matches("clio rouge", "Renault Clio", "Bleu nuit")).toBe(false);
  });

  it("retrouve une immatriculation écrite avec ou sans tirets", () => {
    expect(matches("ab-123", "AB123CD")).toBe(true);
    expect(matches("ab123cd", "AB-123-CD")).toBe(true);
    expect(matches("zz", "AB123CD")).toBe(false);
  });

  it("une recherche vide ne correspond à rien", () => {
    expect(matches("   ", "Flotte")).toBe(false);
  });
});
