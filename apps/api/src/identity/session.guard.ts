import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request } from "express";
import { IdentityService, type AuthenticatedUser } from "./identity.service.js";

export const SESSION_COOKIE = "locauto_session";

/** Lit un cookie sans dépendance externe. */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return undefined;
}

type RequestWithUser = Request & { user?: AuthenticatedUser };

/** Exige une session valide. Place l'utilisateur connecté sur la requête. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<RequestWithUser>();
    const token = readCookie(req, SESSION_COOKIE);
    const user = token ? await this.identity.authenticate(token) : null;
    if (!user) {
      throw new UnauthorizedException({ code: "UNAUTHENTICATED", message: "Connexion requise." });
    }
    req.user = user;
    return true;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const user = context.switchToHttp().getRequest<RequestWithUser>().user;
    if (!user)
      throw new UnauthorizedException({ code: "UNAUTHENTICATED", message: "Connexion requise." });
    return user;
  },
);
