import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";

/** Format unique des erreurs renvoyées par l'API. */
export interface ApiError {
  code: string;
  message: string;
  details?: unknown;
}

const DEFAULT_CODES: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  422: "VALIDATION_FAILED",
  503: "SERVICE_UNAVAILABLE",
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const fromBody = typeof body === "object" && body !== null ? (body as Partial<ApiError>) : {};
      const error: ApiError = {
        code:
          typeof fromBody.code === "string" ? fromBody.code : (DEFAULT_CODES[status] ?? "ERROR"),
        message: typeof fromBody.message === "string" ? fromBody.message : exception.message,
        ...(fromBody.details !== undefined ? { details: fromBody.details } : {}),
      };
      response.status(status).json(error);
      return;
    }

    // Corps refusé par le lecteur de requêtes (trop lourd, mal formé) : erreur du client, pas du serveur.
    const parser = bodyParserError(exception);
    if (parser) {
      response.status(parser.status).json(parser.error);
      return;
    }

    // Erreur inattendue : on la journalise en détail, mais on ne divulgue rien au client.
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    const error: ApiError = { code: "INTERNAL_ERROR", message: "Une erreur interne est survenue." };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(error);
  }
}

/** Erreurs levées par body-parser avant le contrôleur (elles portent `type` et `status`). */
function bodyParserError(exception: unknown): { status: number; error: ApiError } | null {
  if (typeof exception !== "object" || exception === null) return null;
  const { type, status } = exception as { type?: unknown; status?: unknown };
  if (type === "entity.too.large") {
    return {
      status: 413,
      error: { code: "PAYLOAD_TOO_LARGE", message: "Fichier trop lourd : 3 Mo au maximum." },
    };
  }
  if (typeof type === "string" && typeof status === "number" && status >= 400 && status < 500) {
    return {
      status,
      error: { code: DEFAULT_CODES[status] ?? "BAD_REQUEST", message: "Requête illisible." },
    };
  }
  return null;
}
