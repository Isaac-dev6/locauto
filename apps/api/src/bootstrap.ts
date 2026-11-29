import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import type { INestApplication } from "@nestjs/common";
import { AppModule } from "./app.module.js";
import { ApiExceptionFilter } from "./common/http-exception.filter.js";
import type { Env } from "./config/env.js";

/** Construit l'application (utilisé par main.ts et par les tests). */
export async function createApp(env: Env): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule.forRoot(env), {
    logger: env.NODE_ENV === "test" ? false : ["log", "warn", "error"],
  });
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
  return app;
}
