import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import {
  and,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  max,
  sql,
} from "drizzle-orm";
import {
  auditLogs,
  bookings,
  customers,
  invitations,
  memberships,
  organizations,
  users,
  vehicles,
  withTenant,
  type DbHandle,
} from "@locauto/db";
import { DB } from "../database/database.module.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import type { ListOrganizationsQuery, SuspendOrganizationInput } from "./schemas.js";

/** Au-delà, on demande d'affiner la recherche : la liste calcule l'activité agence par agence. */
const LIST_LIMIT = 200;

export interface OrganizationActivity {
  vehicleCount: number;
  customerCount: number;
  bookingCount: number;
  bookingsLast30Days: number;
  lastBookingAt: Date | null;
}

/**
 * Back-office de l'équipe Locauto (docs/adr/0012-administration.md).
 *
 * L'admin ne lit jamais le contenu des données d'une agence (clients, réservations) : seulement des
 * comptages, obtenus agence par agence avec `withTenant`, donc sans contourner la Row-Level Security.
 */
@Injectable()
export class AdminService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  private get db() {
    return this.handle.db;
  }

  async overview() {
    const [orgs] = await this.db
      .select({
        total: count(),
        suspended: count(organizations.suspendedAt),
        last30Days:
          sql<number>`count(*) filter (where ${organizations.createdAt} >= now() - interval '30 days')`.mapWith(
            Number,
          ),
      })
      .from(organizations);
    const [accounts] = await this.db
      .select({
        total: count(),
        verified: count(users.emailVerifiedAt),
      })
      .from(users);
    return {
      organizationCount: orgs!.total,
      suspendedCount: orgs!.suspended,
      newOrganizationsLast30Days: orgs!.last30Days,
      userCount: accounts!.total,
      verifiedUserCount: accounts!.verified,
    };
  }

  async listOrganizations(query: ListOrganizationsQuery) {
    const conditions = [
      query.q ? ilike(organizations.name, `%${escapeLike(query.q)}%`) : undefined,
      query.status === "active" ? isNull(organizations.suspendedAt) : undefined,
      query.status === "suspended" ? isNotNull(organizations.suspendedAt) : undefined,
    ].filter((c) => c !== undefined);
    const rows = await this.db
      .select({
        id: organizations.id,
        type: organizations.type,
        name: organizations.name,
        createdAt: organizations.createdAt,
        suspendedAt: organizations.suspendedAt,
      })
      .from(organizations)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(organizations.createdAt))
      .limit(LIST_LIMIT + 1);
    const truncated = rows.length > LIST_LIMIT;
    const page = rows.slice(0, LIST_LIMIT);
    if (page.length === 0) return { organizations: [], truncated };

    const ids = page.map((o) => o.id);
    const memberCounts = await this.db
      .select({ organizationId: memberships.organizationId, n: count() })
      .from(memberships)
      .where(inArray(memberships.organizationId, ids))
      .groupBy(memberships.organizationId);
    const owners = await this.db
      .select({ organizationId: memberships.organizationId, email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(inArray(memberships.organizationId, ids), eq(memberships.role, "owner")))
      .orderBy(memberships.createdAt);

    const result = [];
    for (const org of page) {
      result.push({
        ...org,
        memberCount: memberCounts.find((m) => m.organizationId === org.id)?.n ?? 0,
        ownerEmail: owners.find((o) => o.organizationId === org.id)?.email ?? null,
        activity: await this.activity(org.id),
      });
    }
    return { organizations: result, truncated };
  }

  async getOrganization(id: string) {
    const [org] = await this.db.select().from(organizations).where(eq(organizations.id, id));
    if (!org) throw notFound();
    const members = await this.db
      .select({
        userId: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
        role: memberships.role,
        joinedAt: memberships.createdAt,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.organizationId, id))
      .orderBy(memberships.createdAt);
    const [pending] = await this.db
      .select({ n: count() })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, id),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gte(invitations.expiresAt, sql`now()`),
        ),
      );
    const history = await withTenant(this.db, id, (tx) =>
      tx
        .select({
          id: auditLogs.id,
          action: auditLogs.action,
          after: auditLogs.after,
          createdAt: auditLogs.createdAt,
          actorEmail: users.email,
        })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorUserId))
        .where(inArray(auditLogs.action, ["organization.suspended", "organization.reactivated"]))
        .orderBy(desc(auditLogs.createdAt))
        .limit(20),
    );
    return {
      organization: org,
      members,
      pendingInvitationCount: pending!.n,
      activity: await this.activity(id),
      history: history.map((h) => ({
        id: h.id,
        action: h.action,
        reason: (h.after as { reason?: string } | null)?.reason ?? null,
        createdAt: h.createdAt,
        actorEmail: h.actorEmail,
      })),
    };
  }

  async suspend(id: string, actor: AuthenticatedUser, input: SuspendOrganizationInput) {
    return withTenant(this.db, id, async (tx) => {
      const [org] = await tx
        .select({ suspendedAt: organizations.suspendedAt })
        .from(organizations)
        .where(eq(organizations.id, id))
        .for("update");
      if (!org) throw notFound();
      if (org.suspendedAt) {
        throw new ConflictException({
          code: "ALREADY_SUSPENDED",
          message: "Cette organisation est déjà suspendue.",
        });
      }
      await tx
        .update(organizations)
        .set({ suspendedAt: sql`now()`, suspensionReason: input.reason, updatedAt: sql`now()` })
        .where(eq(organizations.id, id));
      await tx.insert(auditLogs).values({
        organizationId: id,
        actorUserId: actor.id,
        action: "organization.suspended",
        entityType: "organization",
        entityId: id,
        after: { reason: input.reason },
      });
      return { suspended: true };
    });
  }

  async reactivate(id: string, actor: AuthenticatedUser) {
    return withTenant(this.db, id, async (tx) => {
      const [org] = await tx
        .select({ suspendedAt: organizations.suspendedAt, reason: organizations.suspensionReason })
        .from(organizations)
        .where(eq(organizations.id, id))
        .for("update");
      if (!org) throw notFound();
      if (!org.suspendedAt) {
        throw new ConflictException({
          code: "NOT_SUSPENDED",
          message: "Cette organisation n'est pas suspendue.",
        });
      }
      await tx
        .update(organizations)
        .set({ suspendedAt: null, suspensionReason: null, updatedAt: sql`now()` })
        .where(eq(organizations.id, id));
      await tx.insert(auditLogs).values({
        organizationId: id,
        actorUserId: actor.id,
        action: "organization.reactivated",
        entityType: "organization",
        entityId: id,
        before: { reason: org.reason },
      });
      return { suspended: false };
    });
  }

  /** Comptages d'activité d'une agence, lus dans son propre périmètre RLS. */
  private activity(organizationId: string): Promise<OrganizationActivity> {
    return withTenant(this.db, organizationId, async (tx) => {
      const [v] = await tx.select({ n: count() }).from(vehicles).where(isNull(vehicles.retiredAt));
      const [c] = await tx
        .select({ n: count() })
        .from(customers)
        .where(isNull(customers.archivedAt));
      const [b] = await tx
        .select({
          total: count(),
          recent:
            sql<number>`count(*) filter (where ${bookings.createdAt} >= now() - interval '30 days')`.mapWith(
              Number,
            ),
          last: max(bookings.createdAt),
        })
        .from(bookings)
        .where(eq(bookings.status, "confirmed"));
      return {
        vehicleCount: v!.n,
        customerCount: c!.n,
        bookingCount: b!.total,
        bookingsLast30Days: b!.recent,
        lastBookingAt: b!.last,
      };
    });
  }
}

function notFound() {
  return new NotFoundException({ code: "NOT_FOUND", message: "Organisation introuvable." });
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}
