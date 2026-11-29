/** Montants : toujours manipulés en centimes entiers, affichés en euros. */

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

export function formatCents(cents: number): string {
  return euros.format(cents / 100);
}

/** « 180 », « 180,5 », « 1 250,00 € » → centimes ; null si la saisie n'est pas un montant. */
export function parseEuros(input: string): number | null {
  const cleaned = input.replace(/[\s\u202f\u00a0\u20ac]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

/** Centimes → valeur d'un champ de saisie (« 180,50 »). */
export function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace(".", ",");
}
