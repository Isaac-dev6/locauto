import { Controller, Get, Inject, ServiceUnavailableException } from "@nestjs/common";
import { sql } from "drizzle-orm";
import type { DbHandle } from "@locauto/db";
import { DB } from "../database/database.module.js";

/** Point de contrôle utilisé par l'hébergeur pour savoir si l'API est en état de servir. */
@Controller("health")
export class HealthController {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  @Get()
  async check(): Promise<{ status: "ok"; database: "ok" }> {
    try {
      await this.handle.db.execute(sql`select 1`);
    } catch {
      throw new ServiceUnavailableException({
        code: "DATABASE_UNAVAILABLE",
        message: "La base de données ne répond pas.",
      });
    }
    return { status: "ok", database: "ok" };
  }
}
