/**
 * Teinte approximative d'une carrosserie à partir de la couleur saisie librement (« Gris platine »,
 * « bleu nuit métallisé »…). Les mots les plus précis passent avant les mots généraux.
 * Couleur absente ou inconnue : gris neutre, pour ne rien inventer.
 */
const PAINTS: Array<[RegExp, string]> = [
  [/bleu nuit|marine/, "#1f2a3d"],
  [/bordeaux|grenat/, "#6e1a2d"],
  [/gris (fonc|anthracite|acier|titane)|anthracite/, "#4a4e55"],
  [/vert (fonc|sapin|anglais)/, "#23402f"],
  [/nacr|perle|ivoire|cr[eè]me/, "#ece8df"],
  [/blanc/, "#f2f2f0"],
  [/noir/, "#26262a"],
  [/argent|platine|alu/, "#c9ccd1"],
  [/gris/, "#9a9ea6"],
  [/bleu/, "#2f5aa8"],
  [/rouge/, "#b3202c"],
  [/vert|kaki/, "#3f7a4f"],
  [/jaune/, "#e2b51f"],
  [/orange|cuivre/, "#d46a1f"],
  [/marron|brun|bronze|chocolat/, "#6b4a33"],
  [/beige|sable|champagne/, "#d6c7a8"],
  [/violet|mauve|prune/, "#5b3a73"],
  [/rose/, "#d98ca0"],
];

export const NEUTRAL_PAINT = "#b9bcc2";

export function paintFor(color: string | null | undefined): string {
  if (!color) return NEUTRAL_PAINT;
  const text = color.toLowerCase();
  for (const [pattern, hex] of PAINTS) if (pattern.test(text)) return hex;
  return NEUTRAL_PAINT;
}

/** Éclaircit (f > 0) ou assombrit (f < 0) une teinte « #rrggbb », pour le modelé du dessin. */
export function shadePaint(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255]
    .map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")}`;
}
