import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { eq } from "drizzle-orm";
import { platformAdmins, type DbHandle } from "@locauto/db";
import { DB } from "../database/database.module.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import { SessionGuard } from "../identity/session.guard.js";

/**
 * Réserve une route à l'équipe Locauto. Le droit est relu en base à chaque requête :
 * un administrateur retiré (`pnpm admin revoke`) perd l'accès immédiatement.
 */
@Injectable()
export class PlatformAdminGuard implements CanActivate {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const user = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>().user;
    const [admin] = user
      ? await this.handle.db
          .select({ userId: platformAdmins.userId })
          .from(platformAdmins)
          .where(eq(platformAdmins.userId, user.id))
      : [];
    if (!admin) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cette page est réservée à l'équipe Locauto.",
      });
    }
    return true;
  }
}

export function AdminRoute() {
  return applyDecorators(UseGuards(SessionGuard, PlatformAdminGuard));
}
