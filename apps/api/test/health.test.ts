import "reflect-metadata";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../src/bootstrap.js";
import { loadEnv } from "../src/config/env.js";

const DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgres://locauto:locauto@localhost:5432/locauto_test";

describe("GET /health", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp(loadEnv({ NODE_ENV: "test", DATABASE_URL }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("répond ok quand la base est joignable", async () => {
    const res = await request(app.getHttpServer()).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok", database: "ok" });
  });

  it("renvoie une erreur au format unique pour une route inconnue", async () => {
    const res = await request(app.getHttpServer()).get("/inexistant");
    expect(res.status).toBe(404);
    expect(res.body.code).toBe("NOT_FOUND");
    expect(typeof res.body.message).toBe("string");
  });
});

describe("GET /health quand la base est injoignable", () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createApp(
      loadEnv({ NODE_ENV: "test", DATABASE_URL: "postgres://nobody:wrong@127.0.0.1:1/nothing" }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("répond 503 avec un code explicite", async () => {
    const res = await request(app.getHttpServer()).get("/health");
    expect(res.status).toBe(503);
    expect(res.body.code).toBe("DATABASE_UNAVAILABLE");
  });
});

describe("configuration", () => {
  it("refuse de démarrer sans DATABASE_URL", () => {
    expect(() => loadEnv({})).toThrow(/Configuration invalide/);
  });
});
