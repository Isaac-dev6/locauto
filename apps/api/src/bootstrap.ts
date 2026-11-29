import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module.js";
import { ApiExceptionFilter } from "./common/http-exception.filter.js";
import type { Env } from "./config/env.js";

/** Construit l'application (utilisé par main.ts et par les tests). */
export async function createApp(env: Env): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    logger: env.NODE_ENV === "test" ? false : ["log", "warn", "error"],
  });
  // Derrière l'hébergeur, l'adresse IP réelle du client est transmise par le proxy.
  if (env.NODE_ENV === "production") app.set("trust proxy", 1);
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableCors({ origin: env.WEB_ORIGIN, credentials: true });
  app.enableShutdownHooks();
  return app;
}
