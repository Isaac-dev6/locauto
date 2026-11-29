import { describe, expect, it } from "vitest";
import { fitWithin } from "../lib/photo-resize";

describe("réduction des photos avant envoi", () => {
  it("ramène le grand côté à 1 600 px en gardant les proportions", () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  });

  it("n'agrandit jamais une petite photo", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("accepte une autre taille maximale", () => {
    expect(fitWithin(2000, 1000, 1000)).toEqual({ width: 1000, height: 500 });
  });
});
