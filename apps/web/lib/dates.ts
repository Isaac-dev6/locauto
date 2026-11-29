/**
 * Heures « murales » dans le fuseau de l'agence. Une réservation de 9 h à Lyon reste à 9 h,
 * même consultée depuis un ordinateur réglé sur un autre fuseau.
 */

function parts(date: Date, timeZone: string) {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

/** Décalage du fuseau à cet instant, en millisecondes (ex. +3 600 000 à Paris en hiver). */
function offset(date: Date, timeZone: string): number {
  const p = parts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

const LOCAL_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/**
 * « 2026-12-01T09:00 » saisi dans le fuseau de l'agence → instant ISO UTC.
 * Renvoie null si la saisie est incomplète.
 */
export function zonedToIso(local: string, timeZone: string): string | null {
  const m = LOCAL_RE.exec(local);
  if (!m) return null;
  const wall = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  let guess = wall - offset(new Date(wall), timeZone);
  // Deuxième passe pour les changements d'heure.
  guess = wall - offset(new Date(guess), timeZone);
  return new Date(guess).toISOString();
}

/** Instant ISO → « 2026-12-01T09:00 » dans le fuseau de l'agence (valeur d'un champ datetime-local). */
export function isoToZoned(iso: string, timeZone: string): string {
  const p = parts(new Date(iso), timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** « lun. 7 déc. 2026, 09:00 » */
export function formatDateTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Durée lisible d'une location : « 3 jours », « 1 jour et 4 h », « 5 h ». */
export function formatDuration(startIso: string, endIso: string): string {
  const hours = Math.round((Date.parse(endIso) - Date.parse(startIso)) / 3_600_000);
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  const d = days > 0 ? `${days} jour${days > 1 ? "s" : ""}` : "";
  const h = rest > 0 ? `${rest} h` : "";
  return [d, h].filter(Boolean).join(" et ") || "moins d'une heure";
}

// --- Jours calendaires (« AAAA-MM-JJ »), pour le planning ---------------------------

/** Date du jour dans le fuseau de l'agence. */
export function todayIn(timeZone: string): string {
  return isoToZoned(new Date().toISOString(), timeZone).slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Lundi de la semaine du jour donné. */
export function startOfWeek(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = dimanche
  return addDays(day, weekday === 0 ? -6 : 1 - weekday);
}

const dayFormat = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...options });

/** « lun. » et « 7 » pour l'en-tête d'une colonne. */
export function dayHeader(day: string): { weekday: string; date: string; month: string } {
  const d = new Date(`${day}T00:00:00Z`);
  return {
    weekday: dayFormat({ weekday: "short" }).format(d),
    date: dayFormat({ day: "numeric" }).format(d),
    month: dayFormat({ month: "short" }).format(d),
  };
}

/** « lundi 7 décembre » */
export function formatLongDay(day: string): string {
  return dayFormat({ weekday: "long", day: "numeric", month: "long" }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/** « 7 – 20 déc. 2026 » ou « 28 déc. 2026 – 10 janv. 2027 ». */
export function formatDayRange(first: string, last: string): string {
  const a = new Date(`${first}T00:00:00Z`);
  const b = new Date(`${last}T00:00:00Z`);
  const full = dayFormat({ day: "numeric", month: "short", year: "numeric" });
  if (first.slice(0, 7) === last.slice(0, 7)) {
    return `${dayFormat({ day: "numeric" }).format(a)} – ${full.format(b)}`;
  }
  if (first.slice(0, 4) === last.slice(0, 4)) {
    return `${dayFormat({ day: "numeric", month: "short" }).format(a)} – ${full.format(b)}`;
  }
  return `${full.format(a)} – ${full.format(b)}`;
}

/** Premier jour du mois du jour donné. */
export function startOfMonth(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** Premier jour du mois décalé de `n` mois. */
export function addMonths(day: string, n: number): string {
  const d = new Date(`${startOfMonth(day)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** Nombre de jours du mois du jour donné. */
export function daysInMonth(day: string): number {
  const d = new Date(`${addMonths(day, 1)}T00:00:00Z`);
  d.setUTCDate(0);
  return d.getUTCDate();
}

/** « décembre 2026 » */
export function formatMonth(day: string): string {
  return dayFormat({ month: "long", year: "numeric" }).format(new Date(`${day}T00:00:00Z`));
}
