/**
 * Recherche tolérante pour la recherche rapide (⌘K) : sans accents ni majuscules, chaque mot
 * saisi doit apparaître ; les tirets et espaces d'une immatriculation sont ignorés.
 */
export function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

export function matches(query: string, ...fields: Array<string | null | undefined>): boolean {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  const haystack = fields.filter(Boolean).map((f) => normalize(f!));
  const compact = haystack.map((f) => f.replace(/[^a-z0-9]/g, ""));
  return words.every((w) => {
    const bare = w.replace(/[^a-z0-9]/g, "");
    return (
      haystack.some((f) => f.includes(w)) ||
      (bare.length > 1 && compact.some((f) => f.includes(bare)))
    );
  });
}
