/**
 * Mémorise la page où revenir après la vérification de l'e-mail (par exemple une invitation).
 * Le lien de vérification s'ouvre souvent dans un nouvel onglet : on utilise donc localStorage.
 * Ce n'est qu'un confort de navigation, jamais une donnée de sécurité.
 */
const KEY = "locauto.pendingNext";

export function rememberNext(path: string | null): void {
  try {
    if (path) localStorage.setItem(KEY, path);
    else localStorage.removeItem(KEY);
  } catch {
    // Stockage indisponible (navigation privée) : on ignore.
  }
}

export function readPendingNext(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function clearPendingNext(): void {
  rememberNext(null);
}
