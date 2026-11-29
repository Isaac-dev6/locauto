import type { Organization, Role } from "./api";

export interface AdminOverview {
  organizationCount: number;
  suspendedCount: number;
  newOrganizationsLast30Days: number;
  userCount: number;
  verifiedUserCount: number;
}

/** Comptages seulement : l'admin ne voit jamais les clients ni les réservations d'une agence. */
export interface OrganizationActivity {
  vehicleCount: number;
  customerCount: number;
  bookingCount: number;
  bookingsLast30Days: number;
  lastBookingAt: string | null;
}

export interface AdminOrganizationRow {
  id: string;
  type: Organization["type"];
  name: string;
  createdAt: string;
  suspendedAt: string | null;
  memberCount: number;
  ownerEmail: string | null;
  activity: OrganizationActivity;
}

export interface AdminOrganizationDetail {
  organization: Organization & {
    createdAt: string;
    suspendedAt: string | null;
    suspensionReason: string | null;
  };
  members: Array<{
    userId: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
    role: Role;
    joinedAt: string;
    emailVerifiedAt: string | null;
  }>;
  pendingInvitationCount: number;
  activity: OrganizationActivity;
  history: Array<{
    id: string;
    action: "organization.suspended" | "organization.reactivated";
    reason: string | null;
    createdAt: string;
    actorEmail: string | null;
  }>;
}

/** Les dates du back-office sont lues à l'heure de Paris. */
export const ADMIN_TIME_ZONE = "Europe/Paris";
