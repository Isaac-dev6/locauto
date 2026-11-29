import { ForbiddenException, Inject, Injectable, type NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, Response } from "express";
import { ENV, type Env } from "../config/env.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Protection CSRF : une requête qui modifie des données et qui vient d'un navigateur
 * doit provenir du site Locauto. Complète le cookie de session `SameSite=Lax`.
 */
@Injectable()
export class OriginCheckMiddleware implements NestMiddleware {
  constructor(@Inject(ENV) private readonly env: Env) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    const origin = req.headers.origin;
    if (!SAFE_METHODS.has(req.method) && origin && origin !== this.env.WEB_ORIGIN) {
      throw new ForbiddenException({ code: "FORBIDDEN_ORIGIN", message: "Origine non autorisée." });
    }
    next();
  }
}
