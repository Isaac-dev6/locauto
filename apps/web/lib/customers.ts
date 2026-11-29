export interface Customer {
  id: string;
  firstName: string;
  lastName: string;
  companyName: string | null;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  addressLine: string | null;
  postalCode: string | null;
  city: string | null;
  country: string;
  licenseNumber: string | null;
  licenseIssuedOn: string | null;
  licenseCountry: string | null;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function customerName(c: Pick<Customer, "firstName" | "lastName">): string {
  return `${c.firstName} ${c.lastName}`;
}

/** « 0612345678 » → « 06 12 34 56 78 » ; « +33612345678 » → « +33 6 12 34 56 78 ». */
export function formatPhone(value: string | null): string | null {
  if (!value) return null;
  if (/^0\d{9}$/.test(value)) return value.replace(/(\d{2})(?=\d)/g, "$1 ");
  const fr = /^\+33(\d)(\d{8})$/.exec(value);
  if (fr) return `+33 ${fr[1]} ${fr[2]!.replace(/(\d{2})(?=\d)/g, "$1 ")}`;
  return value;
}

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Date calendaire « 1990-04-12 » → « 12 avril 1990 » (sans décalage de fuseau). */
export function formatCalendarDate(value: string | null): string | null {
  if (!value) return null;
  // En français, le premier du mois s'écrit « 1er ».
  return dateFormat.format(new Date(`${value}T00:00:00Z`)).replace(/^1 /, "1er ");
}

/** Âge révolu à aujourd'hui. */
export function ageFrom(birthDate: string | null): number | null {
  if (!birthDate) return null;
  const [y, m, d] = birthDate.split("-").map(Number) as [number, number, number];
  const now = new Date();
  let age = now.getFullYear() - y;
  if (now.getMonth() + 1 < m || (now.getMonth() + 1 === m && now.getDate() < d)) age -= 1;
  return age;
}

/** Années de permis révolues. */
export const licenseYears = ageFrom;
