/**
 * Client HTTP de l'espace web. Toutes les requêtes passent par `/api/*`, que Next.js relaie
 * vers l'API : le cookie de session reste ainsi sur le même domaine (httpOnly, SameSite=Lax).
 */

export interface FieldIssue {
  field: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Erreurs de validation champ par champ, quand l'API en renvoie (422). */
  fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.details)) return {};
    const out: Record<string, string> = {};
    for (const issue of this.details as FieldIssue[]) {
      if (issue && typeof issue.field === "string" && !(issue.field in out)) {
        out[issue.field] = issue.message;
      }
    }
    return out;
  }
}

const NETWORK_MESSAGE =
  "Le service ne répond pas. Vérifiez votre connexion, puis réessayez dans un instant.";

export async function api<T = void>(
  path: string,
  options: { method?: string; body?: unknown; file?: Blob } = {},
): Promise<T> {
  // `file` : contenu brut (photo), envoyé avec son propre type ; `body` : objet envoyé en JSON.
  const hasBody = options.body !== undefined || options.file !== undefined;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method: options.method ?? (hasBody ? "POST" : "GET"),
      credentials: "include",
      headers: options.file
        ? { "Content-Type": options.file.type }
        : options.body === undefined
          ? undefined
          : { "Content-Type": "application/json" },
      body: options.file ?? (options.body === undefined ? undefined : JSON.stringify(options.body)),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", NETWORK_MESSAGE);
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
  }

  if (!response.ok) {
    const err = (data ?? {}) as { code?: unknown; message?: unknown; details?: unknown };
    throw new ApiError(
      response.status,
      typeof err.code === "string" ? err.code : response.status >= 500 ? "SERVER_ERROR" : "ERROR",
      typeof err.message === "string" && response.status < 500
        ? err.message
        : response.status >= 500
          ? "Une erreur est survenue de notre côté. Réessayez dans un instant."
          : "La requête n'a pas abouti.",
      err.details,
    );
  }
  return data as T;
}

/** Message lisible pour n'importe quelle erreur levée par `api()`. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Une erreur inattendue est survenue.";
}

// --- Types des réponses de l'API -------------------------------------------------------------

export type Role = "owner" | "manager" | "agent" | "accountant";

export interface Profile {
  user: {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    emailVerifiedAt: string | null;
  };
  memberships: Array<{ organizationId: string; name: string; role: Role; suspended: boolean }>;
  /** Membre de l'équipe Locauto : accès au back-office `/admin`. */
  isPlatformAdmin: boolean;
}

export interface Organization {
  id: string;
  type: "agency" | "company" | "network";
  name: string;
  legalName: string | null;
  siret: string | null;
  /** Fuseau horaire de l'agence (ex. Europe/Paris) : les heures de réservation s'y lisent. */
  timezone: string;
}

export interface CurrentOrganization {
  organization: Organization;
  role: Role;
  capabilities: string[];
}

export interface Member {
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: Role;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  expiresAt: string;
  createdAt: string;
}

export const ROLE_LABELS: Record<Role, string> = {
  owner: "Propriétaire",
  manager: "Gestionnaire",
  agent: "Agent",
  accountant: "Comptable",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  owner: "Tous les droits, y compris l'abonnement et la suppression de l'organisation.",
  manager: "Gère la flotte, les tarifs, les clients et les réservations. Consulte l'équipe.",
  agent: "Gère les clients et les réservations au comptoir.",
  accountant: "Consulte les réservations, la facturation et les statistiques.",
};

/** Évite les redirections ouvertes : seuls les chemins internes sont acceptés. */
export function safeNext(value: string | null | undefined, fallback = "/pro"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}
