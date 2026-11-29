import {
  applyDecorators,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UseGuards,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { and, eq } from "drizzle-orm";
import { memberships, organizations, type DbHandle } from "@locauto/db";
import { DB } from "../database/database.module.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { SessionGuard } from "../identity/session.guard.js";
import { can, type Capability, type Role } from "./permissions.js";

export interface TenantContext {
  organizationId: string;
  role: Role;
}

type TenantRequest = Request & { user?: AuthenticatedUser; tenant?: TenantContext };

const CAPABILITY_KEY = "locauto:capability";

/**
 * Vérifie que l'utilisateur connecté est membre de son organisation active (relu en base à chaque requête,
 * pour qu'un membre retiré perde l'accès immédiatement), que l'organisation n'est pas suspendue
 * et qu'il a la capacité demandée.
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(
    @Inject(DB) private readonly handle: DbHandle,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<TenantRequest>();
    const user = req.user;
    if (!user?.activeOrganizationId) {
      throw new ForbiddenException({
        code: "NO_ACTIVE_ORGANIZATION",
        message: "Aucune organisation sélectionnée.",
      });
    }
    const [membership] = await this.handle.db
      .select({ role: memberships.role, suspendedAt: organizations.suspendedAt })
      .from(memberships)
      .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
      .where(
        and(
          eq(memberships.userId, user.id),
          eq(memberships.organizationId, user.activeOrganizationId),
        ),
      );
    if (!membership) {
      throw new ForbiddenException({
        code: "NOT_A_MEMBER",
        message: "Vous n'êtes plus membre de cette organisation.",
      });
    }
    if (membership.suspendedAt) {
      throw new ForbiddenException({
        code: "ORGANIZATION_SUSPENDED",
        message:
          "L'accès de cette organisation à Locauto est suspendu. Contactez l'équipe Locauto pour le rétablir.",
      });
    }
    const required = this.reflector.get<Capability | undefined>(
      CAPABILITY_KEY,
      context.getHandler(),
    );
    if (required && !can(membership.role, required)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Votre rôle ne permet pas cette action.",
      });
    }
    req.tenant = { organizationId: user.activeOrganizationId, role: membership.role };
    return true;
  }
}

/** Route réservée aux membres de l'organisation active, avec éventuellement une capacité requise. */
export function TenantRoute(capability?: Capability) {
  return applyDecorators(
    SetMetadata(CAPABILITY_KEY, capability),
    UseGuards(SessionGuard, TenantGuard),
  );
}

export const CurrentTenant = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantContext => {
    const tenant = context.switchToHttp().getRequest<TenantRequest>().tenant;
    if (!tenant) {
      throw new ForbiddenException({
        code: "NO_ACTIVE_ORGANIZATION",
        message: "Aucune organisation sélectionnée.",
      });
    }
    return tenant;
  },
);
