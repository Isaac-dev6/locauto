import { describe, expect, it } from "vitest";
import { NEUTRAL_PAINT, paintFor } from "../lib/vehicle-paint";

describe("paintFor", () => {
  it("reconnaît les couleurs saisies librement, sans tenir compte de la casse", () => {
    expect(paintFor("Blanc")).toBe(paintFor("blanc glacier"));
    expect(paintFor("Rouge flamme")).not.toBe(NEUTRAL_PAINT);
  });

  it("donne la priorité à la nuance la plus précise", () => {
    expect(paintFor("Bleu nuit")).not.toBe(paintFor("Bleu"));
    expect(paintFor("Blanc nacré")).not.toBe(paintFor("Blanc"));
    expect(paintFor("Gris anthracite")).not.toBe(paintFor("Gris"));
  });

  it("reste neutre quand la couleur est absente ou inconnue", () => {
    expect(paintFor(null)).toBe(NEUTRAL_PAINT);
    expect(paintFor("")).toBe(NEUTRAL_PAINT);
    expect(paintFor("Arc-en-ciel")).toBe(NEUTRAL_PAINT);
  });
});
