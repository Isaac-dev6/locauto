import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
  BadRequestException,
} from "@nestjs/common";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import {
  authTokens,
  loginAttempts,
  memberships,
  organizations,
  platformAdmins,
  sessions,
  users,
  type DbHandle,
} from "@locauto/db";
import { DB } from "../database/database.module.js";
import { ENV, type Env } from "../config/env.js";
import { MAILER, type Mailer } from "../mail/mailer.js";
import { getDummyHash, hashPassword, randomToken, sha256, verifyPassword } from "./crypto.js";
import { alreadyRegisteredEmail, passwordResetEmail, verificationEmail } from "./emails.js";
import type { LoginInput, SignupInput } from "./schemas.js";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILED_PER_EMAIL = 5;
export const MAX_FAILED_PER_IP = 30;

export interface RequestContext {
  ip: string | null;
  userAgent: string | null;
}

export interface AuthenticatedUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  sessionId: string;
  activeOrganizationId: string | null;
}

@Injectable()
export class IdentityService {
  private readonly logger = new Logger(IdentityService.name);

  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(ENV) private readonly env: Env,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {}

  private get db() {
    return this.handle.db;
  }

  /**
   * Inscription. La réponse est identique que l'adresse soit nouvelle ou déjà utilisée,
   * pour ne pas révéler qui a un compte ; le titulaire existant reçoit un e-mail d'information.
   */
  async signup(input: SignupInput): Promise<void> {
    const passwordHash = await hashPassword(input.password);
    const [created] = await this.db
      .insert(users)
      .values({
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
      })
      .onConflictDoNothing()
      .returning({ id: users.id });

    if (!created) {
      await this.safeSend(alreadyRegisteredEmail(input.email, `${this.env.WEB_ORIGIN}/connexion`));
      return;
    }
    const token = await this.issueToken(created.id, "email_verification", VERIFICATION_TTL_MS);
    await this.safeSend(
      verificationEmail(
        input.email,
        input.firstName,
        `${this.env.WEB_ORIGIN}/verifier-email?token=${token}`,
      ),
    );
  }

  /** Renvoie un lien de vérification si le compte existe et n'est pas encore vérifié (réponse identique sinon). */
  async resendVerification(email: string): Promise<void> {
    const [user] = await this.db
      .select({ id: users.id, firstName: users.firstName, verified: users.emailVerifiedAt })
      .from(users)
      .where(eq(sql`lower(${users.email})`, email));
    if (!user || user.verified) return;
    const token = await this.issueToken(user.id, "email_verification", VERIFICATION_TTL_MS);
    await this.safeSend(
      verificationEmail(
        email,
        user.firstName ?? "",
        `${this.env.WEB_ORIGIN}/verifier-email?token=${token}`,
      ),
    );
  }

  async verifyEmail(token: string): Promise<void> {
    const userId = await this.consumeToken(token, "email_verification");
    await this.db
      .update(users)
      .set({
        emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
        updatedAt: sql`now()`,
      })
      .where(eq(users.id, userId));
  }

  /** Connexion. Renvoie le jeton de session à placer dans le cookie. */
  async login(input: LoginInput, ctx: RequestContext): Promise<{ token: string; expiresAt: Date }> {
    await this.assertNotRateLimited(input.email, ctx.ip);

    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(sql`lower(${users.email})`, input.email));

    const ok = user?.passwordHash
      ? await verifyPassword(user.passwordHash, input.password)
      : (await verifyPassword(await getDummyHash(), input.password), false);

    await this.db.insert(loginAttempts).values({ email: input.email, ip: ctx.ip, succeeded: ok });

    if (!user || !ok) {
      throw new UnauthorizedException({
        code: "INVALID_CREDENTIALS",
        message: "E-mail ou mot de passe incorrect.",
      });
    }
    if (!user.emailVerifiedAt) {
      throw new ForbiddenException({
        code: "EMAIL_NOT_VERIFIED",
        message: "Confirmez votre adresse e-mail avant de vous connecter.",
      });
    }

    const token = randomToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const [firstMembership] = await this.db
      .select({ organizationId: memberships.organizationId })
      .from(memberships)
      .where(eq(memberships.userId, user.id))
      .orderBy(memberships.createdAt)
      .limit(1);

    await this.db.insert(sessions).values({
      userId: user.id,
      tokenHash: sha256(token),
      activeOrganizationId: firstMembership?.organizationId ?? null,
      ip: ctx.ip,
      userAgent: ctx.userAgent?.slice(0, 500) ?? null,
      expiresAt,
    });
    return { token, expiresAt };
  }

  /** Retrouve l'utilisateur d'un jeton de session valide (non expiré, non révoqué). */
  async authenticate(token: string): Promise<AuthenticatedUser | null> {
    const [row] = await this.db
      .select({
        sessionId: sessions.id,
        activeOrganizationId: sessions.activeOrganizationId,
        id: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, sha256(token)),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, sql`now()`),
        ),
      );
    if (!row) return null;
    // Mise à jour de la dernière activité au plus une fois par minute.
    await this.db
      .update(sessions)
      .set({ lastSeenAt: sql`now()` })
      .where(
        and(
          eq(sessions.id, row.sessionId),
          sql`${sessions.lastSeenAt} < now() - interval '1 minute'`,
        ),
      );
    return row;
  }

  async logout(sessionId: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(and(eq(sessions.id, sessionId), isNull(sessions.revokedAt)));
  }

  async listSessions(userId: string, currentSessionId: string) {
    const rows = await this.db
      .select({
        id: sessions.id,
        ip: sessions.ip,
        userAgent: sessions.userAgent,
        createdAt: sessions.createdAt,
        lastSeenAt: sessions.lastSeenAt,
        expiresAt: sessions.expiresAt,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, sql`now()`),
        ),
      )
      .orderBy(sessions.createdAt);
    return rows.map((r) => ({ ...r, current: r.id === currentSessionId }));
  }

  /** Ferme une session de l'utilisateur. Une session d'un autre utilisateur est traitée comme introuvable. */
  async revokeSession(userId: string, sessionId: string): Promise<boolean> {
    const revoked = await this.db
      .update(sessions)
      .set({ revokedAt: sql`now()` })
      .where(
        and(eq(sessions.id, sessionId), eq(sessions.userId, userId), isNull(sessions.revokedAt)),
      )
      .returning({ id: sessions.id });
    return revoked.length > 0;
  }

  /** Mot de passe oublié : même réponse que l'adresse existe ou non. */
  async requestPasswordReset(email: string): Promise<void> {
    const [user] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(sql`lower(${users.email})`, email));
    if (!user) return;
    const token = await this.issueToken(user.id, "password_reset", RESET_TTL_MS);
    await this.safeSend(
      passwordResetEmail(email, `${this.env.WEB_ORIGIN}/nouveau-mot-de-passe?token=${token}`),
    );
  }

  /** Nouveau mot de passe : ferme toutes les sessions et confirme l'adresse (le lien prouve sa possession). */
  async resetPassword(token: string, newPassword: string): Promise<void> {
    const passwordHash = await hashPassword(newPassword);
    await this.db.transaction(async (tx) => {
      const userId = await this.consumeToken(token, "password_reset", tx);
      await tx
        .update(users)
        .set({
          passwordHash,
          emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())`,
          updatedAt: sql`now()`,
        })
        .where(eq(users.id, userId));
      await tx
        .update(sessions)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    });
  }

  async getProfile(userId: string) {
    const [user] = await this.db
      .select({
        id: users.id,
        email: users.email,
        firstName: users.firstName,
        lastName: users.lastName,
        emailVerifiedAt: users.emailVerifiedAt,
      })
      .from(users)
      .where(eq(users.id, userId));
    const orgs = await this.db
      .select({
        organizationId: organizations.id,
        name: organizations.name,
        role: memberships.role,
        suspended: sql<boolean>`${organizations.suspendedAt} is not null`,
      })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(eq(memberships.userId, userId))
      .orderBy(organizations.name);
    const [admin] = await this.db
      .select({ userId: platformAdmins.userId })
      .from(platformAdmins)
      .where(eq(platformAdmins.userId, userId));
    return { user, memberships: orgs, isPlatformAdmin: Boolean(admin) };
  }

  // -------------------------------------------------------------------------

  private async assertNotRateLimited(email: string, ip: string | null): Promise<void> {
    const since = sql`now() - (${LOGIN_WINDOW_MS} * interval '1 millisecond')`;
    const [byEmail] = await this.db
      .select({ n: count() })
      .from(loginAttempts)
      .where(
        and(
          eq(sql`lower(${loginAttempts.email})`, email),
          eq(loginAttempts.succeeded, false),
          gt(loginAttempts.createdAt, since),
        ),
      );
    const [byIp] = ip
      ? await this.db
          .select({ n: count() })
          .from(loginAttempts)
          .where(
            and(
              eq(loginAttempts.ip, ip),
              eq(loginAttempts.succeeded, false),
              gt(loginAttempts.createdAt, since),
            ),
          )
      : [{ n: 0 }];
    if ((byEmail?.n ?? 0) >= MAX_FAILED_PER_EMAIL || (byIp?.n ?? 0) >= MAX_FAILED_PER_IP) {
      throw new HttpException(
        {
          code: "TOO_MANY_ATTEMPTS",
          message:
            "Trop de tentatives. Réessayez dans 15 minutes ou réinitialisez votre mot de passe.",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private async issueToken(
    userId: string,
    purpose: "email_verification" | "password_reset",
    ttlMs: number,
  ): Promise<string> {
    const token = randomToken();
    await this.db.transaction(async (tx) => {
      // Un seul lien valide à la fois : les précédents sont invalidés.
      await tx
        .update(authTokens)
        .set({ usedAt: sql`now()` })
        .where(
          and(
            eq(authTokens.userId, userId),
            eq(authTokens.purpose, purpose),
            isNull(authTokens.usedAt),
          ),
        );
      await tx.insert(authTokens).values({
        userId,
        purpose,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + ttlMs),
      });
    });
    return token;
  }

  /** Marque le jeton comme utilisé et renvoie l'utilisateur ; refuse un jeton inconnu, expiré ou déjà utilisé. */
  private async consumeToken(
    token: string,
    purpose: "email_verification" | "password_reset",
    tx: Pick<DbHandle["db"], "update"> = this.db,
  ): Promise<string> {
    const [row] = await tx
      .update(authTokens)
      .set({ usedAt: sql`now()` })
      .where(
        and(
          eq(authTokens.tokenHash, sha256(token)),
          eq(authTokens.purpose, purpose),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, sql`now()`),
        ),
      )
      .returning({ userId: authTokens.userId });
    if (!row) {
      throw new BadRequestException({
        code: "INVALID_TOKEN",
        message: "Ce lien est invalide ou a expiré. Demandez-en un nouveau.",
      });
    }
    return row.userId;
  }

  /** Un e-mail qui échoue ne doit pas bloquer l'inscription ; l'échec est journalisé. */
  private async safeSend(message: Parameters<Mailer["send"]>[0]): Promise<void> {
    try {
      await this.mailer.send(message);
    } catch (error) {
      this.logger.error(`Échec d'envoi d'e-mail « ${message.subject} » : ${String(error)}`);
    }
  }
}
