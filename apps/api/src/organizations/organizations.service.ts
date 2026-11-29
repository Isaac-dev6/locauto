import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import {
  auditLogs,
  invitations,
  memberships,
  organizations,
  sessions,
  users,
  withTenant,
  type DbHandle,
  type Transaction,
} from "@locauto/db";
import { DB } from "../database/database.module.js";
import { ENV, type Env } from "../config/env.js";
import { MAILER, type Mailer } from "../mail/mailer.js";
import { randomToken, sha256 } from "../identity/crypto.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { capabilitiesOf, type Role } from "./permissions.js";
import type { CreateOrganizationInput, InviteInput } from "./schemas.js";
import type { TenantContext } from "./tenant.guard.js";

const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const ROLE_LABELS: Record<Role, string> = {
  owner: "propriétaire",
  manager: "gestionnaire",
  agent: "agent",
  accountant: "comptable",
};

@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(ENV) private readonly env: Env,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  private get db() {
    return this.handle.db;
  }

  /** Crée l'organisation, en fait le créateur propriétaire et la sélectionne dans sa session. */
  async create(user: AuthenticatedUser, input: CreateOrganizationInput) {
    const org = await this.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(organizations)
        .values({
          type: input.type,
          name: input.name,
          legalName: input.legalName ?? null,
          siret: input.siret ?? null,
        })
        .returning();
      if (!created) throw new Error("organisation non créée");
      await tx
        .insert(memberships)
        .values({ organizationId: created.id, userId: user.id, role: "owner" });
      await tx
        .update(sessions)
        .set({ activeOrganizationId: created.id })
        .where(eq(sessions.id, user.sessionId));
      return created;
    });
    await this.audit(org.id, user.id, "organization.create", "organization", org.id, null, {
      name: org.name,
      type: org.type,
    });
    return org;
  }

  /** Change l'organisation active de la session ; refuse une organisation dont on n'est pas membre. */
  async switchActive(user: AuthenticatedUser, organizationId: string): Promise<void> {
    const [membership] = await this.db
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.organizationId, organizationId)));
    if (!membership) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Organisation introuvable." });
    }
    await this.db
      .update(sessions)
      .set({ activeOrganizationId: organizationId })
      .where(eq(sessions.id, user.sessionId));
  }

  async current(tenant: TenantContext) {
    // Champs explicites : le motif de suspension reste interne à l'équipe Locauto.
    const [org] = await this.db
      .select({
        id: organizations.id,
        type: organizations.type,
        name: organizations.name,
        legalName: organizations.legalName,
        siret: organizations.siret,
        timezone: organizations.timezone,
        createdAt: organizations.createdAt,
        updatedAt: organizations.updatedAt,
      })
      .from(organizations)
      .where(eq(organizations.id, tenant.organizationId));
    return { organization: org, role: tenant.role, capabilities: capabilitiesOf(tenant.role) };
  }

  async listMembers(tenant: TenantContext) {
    return this.db
      .select({
        userId: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
        role: memberships.role,
        joinedAt: memberships.createdAt,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.organizationId, tenant.organizationId))
      .orderBy(memberships.createdAt);
  }

  async changeRole(tenant: TenantContext, actor: AuthenticatedUser, userId: string, role: Role) {
    await this.db.transaction(async (tx) => {
      const current = await this.lockMembership(tx, tenant.organizationId, userId);
      if (current.role === "owner" && role !== "owner") {
        await this.assertAnotherOwner(tx, tenant.organizationId);
      }
      await tx.update(memberships).set({ role }).where(eq(memberships.id, current.id));
    });
    await this.audit(tenant.organizationId, actor.id, "member.role_change", "user", userId, null, {
      role,
    });
  }

  async removeMember(tenant: TenantContext, actor: AuthenticatedUser, userId: string) {
    await this.db.transaction(async (tx) => {
      const current = await this.lockMembership(tx, tenant.organizationId, userId);
      if (current.role === "owner") await this.assertAnotherOwner(tx, tenant.organizationId);
      await tx.delete(memberships).where(eq(memberships.id, current.id));
      // Ses sessions ne pointent plus vers cette organisation.
      await tx
        .update(sessions)
        .set({ activeOrganizationId: null })
        .where(
          and(
            eq(sessions.userId, userId),
            eq(sessions.activeOrganizationId, tenant.organizationId),
          ),
        );
    });
    await this.audit(tenant.organizationId, actor.id, "member.remove", "user", userId, null, null);
  }

  async listInvitations(tenant: TenantContext) {
    return this.db
      .select({
        id: invitations.id,
        email: invitations.email,
        role: invitations.role,
        expiresAt: invitations.expiresAt,
        createdAt: invitations.createdAt,
      })
      .from(invitations)
      .where(
        and(
          eq(invitations.organizationId, tenant.organizationId),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
          gt(invitations.expiresAt, sql`now()`),
        ),
      )
      .orderBy(invitations.createdAt);
  }

  async invite(tenant: TenantContext, actor: AuthenticatedUser, input: InviteInput) {
    const [alreadyMember] = await this.db
      .select({ id: memberships.id })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(
        and(
          eq(memberships.organizationId, tenant.organizationId),
          eq(sql`lower(${users.email})`, input.email),
        ),
      );
    if (alreadyMember) {
      throw new ConflictException({
        code: "ALREADY_MEMBER",
        message: "Cette personne fait déjà partie de l'organisation.",
      });
    }

    const token = randomToken();
    const invitation = await this.db.transaction(async (tx) => {
      // Une nouvelle invitation remplace la précédente pour la même adresse.
      await tx
        .update(invitations)
        .set({ revokedAt: sql`now()` })
        .where(
          and(
            eq(invitations.organizationId, tenant.organizationId),
            eq(invitations.email, input.email),
            isNull(invitations.acceptedAt),
            isNull(invitations.revokedAt),
          ),
        );
      const [created] = await tx
        .insert(invitations)
        .values({
          organizationId: tenant.organizationId,
          email: input.email,
          role: input.role,
          tokenHash: sha256(token),
          invitedByUserId: actor.id,
          expiresAt: new Date(Date.now() + INVITATION_TTL_MS),
        })
        .returning({
          id: invitations.id,
          email: invitations.email,
          role: invitations.role,
          expiresAt: invitations.expiresAt,
        });
      return created!;
    });

    const [org] = await this.db
      .select({ name: organizations.name })
      .from(organizations)
      .where(eq(organizations.id, tenant.organizationId));
    try {
      await this.mailer.send({
        to: input.email,
        subject: `Invitation à rejoindre ${org?.name ?? "une organisation"} sur Locauto`,
        text: `Bonjour,

${actor.firstName ?? "Un membre"} vous invite à rejoindre ${org?.name ?? "son organisation"} sur Locauto en tant que ${ROLE_LABELS[input.role]}.

Pour accepter (lien valable 7 jours) :
${this.env.WEB_ORIGIN}/invitation?token=${token}

Si vous n'avez pas encore de compte, vous pourrez en créer un avec cette adresse e-mail.`,
      });
    } catch (error) {
      this.logger.error(`Échec d'envoi de l'invitation : ${String(error)}`);
    }
    await this.audit(
      tenant.organizationId,
      actor.id,
      "invitation.create",
      "invitation",
      invitation.id,
      null,
      {
        email: input.email,
        role: input.role,
      },
    );
    return invitation;
  }

  async revokeInvitation(tenant: TenantContext, actor: AuthenticatedUser, invitationId: string) {
    const revoked = await this.db
      .update(invitations)
      .set({ revokedAt: sql`now()` })
      .where(
        and(
          eq(invitations.id, invitationId),
          eq(invitations.organizationId, tenant.organizationId),
          isNull(invitations.acceptedAt),
          isNull(invitations.revokedAt),
        ),
      )
      .returning({ id: invitations.id });
    if (revoked.length === 0) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Invitation introuvable." });
    }
    await this.audit(
      tenant.organizationId,
      actor.id,
      "invitation.revoke",
      "invitation",
      invitationId,
      null,
      null,
    );
  }

  /** Accepte une invitation : l'adresse du compte connecté doit être celle qui a été invitée. */
  async acceptInvitation(user: AuthenticatedUser, token: string) {
    const organizationId = await this.db.transaction(async (tx) => {
      const [invitation] = await tx
        .select()
        .from(invitations)
        .where(
          and(
            eq(invitations.tokenHash, sha256(token)),
            isNull(invitations.acceptedAt),
            isNull(invitations.revokedAt),
            gt(invitations.expiresAt, sql`now()`),
          ),
        )
        .for("update");
      if (!invitation) {
        throw new BadRequestException({
          code: "INVALID_TOKEN",
          message: "Cette invitation est invalide, expirée ou déjà utilisée.",
        });
      }
      if (invitation.email.toLowerCase() !== user.email.toLowerCase()) {
        throw new ForbiddenException({
          code: "INVITATION_EMAIL_MISMATCH",
          message: "Cette invitation a été envoyée à une autre adresse e-mail.",
        });
      }
      await tx
        .insert(memberships)
        .values({
          organizationId: invitation.organizationId,
          userId: user.id,
          role: invitation.role,
        })
        .onConflictDoNothing();
      await tx
        .update(invitations)
        .set({ acceptedAt: sql`now()` })
        .where(eq(invitations.id, invitation.id));
      await tx
        .update(sessions)
        .set({ activeOrganizationId: invitation.organizationId })
        .where(eq(sessions.id, user.sessionId));
      return invitation.organizationId;
    });
    await this.audit(organizationId, user.id, "invitation.accept", "user", user.id, null, null);
    return { organizationId };
  }

  // -------------------------------------------------------------------------

  private async lockMembership(tx: Transaction, organizationId: string, userId: string) {
    const [current] = await tx
      .select({ id: memberships.id, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.userId, userId)))
      .for("update");
    if (!current)
      throw new NotFoundException({ code: "NOT_FOUND", message: "Membre introuvable." });
    return current;
  }

  /** Une organisation garde toujours au moins un propriétaire. */
  private async assertAnotherOwner(tx: Transaction, organizationId: string) {
    // Verrouille les propriétaires pour que deux retraits simultanés ne laissent pas l'organisation sans propriétaire.
    const owners = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.organizationId, organizationId), eq(memberships.role, "owner")))
      .for("update");
    if (owners.length <= 1) {
      throw new ConflictException({
        code: "LAST_OWNER",
        message: "L'organisation doit garder au moins un propriétaire.",
      });
    }
  }

  private async audit(
    organizationId: string,
    actorUserId: string,
    action: string,
    entityType: string,
    entityId: string | null,
    before: unknown,
    after: unknown,
  ) {
    await withTenant(this.db, organizationId, (tx) =>
      tx
        .insert(auditLogs)
        .values({ organizationId, actorUserId, action, entityType, entityId, before, after }),
    );
  }
}
