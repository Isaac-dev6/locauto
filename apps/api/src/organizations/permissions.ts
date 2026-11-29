/**
 * Droits des membres d'une organisation.
 * Les modules vérifient une capacité (`bookings.manage`), jamais un rôle directement :
 * on pourra ainsi ajouter des rôles personnalisés sans toucher au code des modules.
 */
export const CAPABILITIES = [
  "organization.manage",
  "billing.manage",
  "members.read",
  "members.manage",
  "fleet.read",
  "fleet.manage",
  "pricing.manage",
  "customers.read",
  "customers.manage",
  "bookings.read",
  "bookings.manage",
  "finance.read",
  "stats.read",
] as const;

export type Capability = (typeof CAPABILITIES)[number];
export type Role = "owner" | "manager" | "agent" | "accountant";

const ROLE_CAPABILITIES: Record<Role, readonly Capability[]> = {
  owner: CAPABILITIES,
  manager: [
    "members.read",
    "fleet.read",
    "fleet.manage",
    "pricing.manage",
    "customers.read",
    "customers.manage",
    "bookings.read",
    "bookings.manage",
    "finance.read",
    "stats.read",
  ],
  agent: ["fleet.read", "customers.read", "customers.manage", "bookings.read", "bookings.manage"],
  accountant: ["bookings.read", "finance.read", "stats.read"],
};

export function capabilitiesOf(role: Role): readonly Capability[] {
  return ROLE_CAPABILITIES[role];
}

export function can(role: Role, capability: Capability): boolean {
  return ROLE_CAPABILITIES[role].includes(capability);
}
