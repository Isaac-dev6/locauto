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

    // Erreur inattendue : on la journalise en détail, mais on ne divulgue rien au client.
    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    const error: ApiError = { code: "INTERNAL_ERROR", message: "Une erreur interne est survenue." };
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(error);
  }
}
