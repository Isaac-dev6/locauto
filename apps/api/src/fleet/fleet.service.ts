import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, gt, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import {
  auditLogs,
  bookings,
  isUniqueViolation,
  vehicles,
  withTenant,
  type DbHandle,
  type Transaction,
} from "@locauto/db";
import { DB } from "../database/database.module.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import type { TenantContext } from "../organizations/tenant.guard.js";
import { vehicleWithCover } from "./cover-photo.js";
import type { CreateVehicleInput, UpdateVehicleInput } from "./schemas.js";

export type Vehicle = typeof vehicles.$inferSelect & { coverPhotoId: string | null };
type VehicleStatus = "active" | "retired" | "all";

const REGISTRATION_TAKEN = {
  code: "REGISTRATION_TAKEN",
  message: "Un véhicule de votre flotte porte déjà cette immatriculation.",
  details: [{ field: "registration", message: "Immatriculation déjà présente dans la flotte." }],
};

/**
 * Flotte d'une organisation. Toutes les requêtes passent par withTenant : la Row-Level Security
 * garantit qu'une agence ne voit ni ne modifie jamais les véhicules d'une autre.
 */
@Injectable()
export class FleetService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  private get db() {
    return this.handle.db;
  }

  list(tenant: TenantContext, status: VehicleStatus): Promise<Vehicle[]> {
    const filter: SQL | undefined =
      status === "active"
        ? isNull(vehicles.retiredAt)
        : status === "retired"
          ? isNotNull(vehicles.retiredAt)
          : undefined;
    return withTenant(this.db, tenant.organizationId, (tx) =>
      tx
        .select(vehicleWithCover())
        .from(vehicles)
        .where(filter)
        .orderBy(asc(vehicles.make), asc(vehicles.model), asc(vehicles.registration)),
    );
  }

  get(tenant: TenantContext, id: string): Promise<Vehicle> {
    return withTenant(this.db, tenant.organizationId, (tx) => this.find(tx, id));
  }

  async create(tenant: TenantContext, actor: AuthenticatedUser, input: CreateVehicleInput) {
    try {
      return await withTenant(this.db, tenant.organizationId, async (tx) => {
        const [created] = await tx
          .insert(vehicles)
          .values({ ...input, organizationId: tenant.organizationId })
          .returning(vehicleWithCover());
        await this.audit(tx, tenant, actor, "vehicle.create", created!.id, null, created);
        return created!;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(REGISTRATION_TAKEN);
      throw error;
    }
  }

  async update(
    tenant: TenantContext,
    actor: AuthenticatedUser,
    id: string,
    input: UpdateVehicleInput,
  ) {
    try {
      return await withTenant(this.db, tenant.organizationId, async (tx) => {
        const before = await this.find(tx, id, true);
        const [after] = await tx
          .update(vehicles)
          .set({ ...input, updatedAt: sql`now()` })
          .where(eq(vehicles.id, id))
          .returning(vehicleWithCover());
        await this.audit(tx, tenant, actor, "vehicle.update", id, before, after);
        return after!;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(REGISTRATION_TAKEN);
      throw error;
    }
  }

  /** Retire le véhicule de la flotte active (vendu, accidenté…). Il reste consultable. */
  retire(tenant: TenantContext, actor: AuthenticatedUser, id: string) {
    return this.setRetired(tenant, actor, id, true);
  }

  reinstate(tenant: TenantContext, actor: AuthenticatedUser, id: string) {
    return this.setRetired(tenant, actor, id, false);
  }

  // -------------------------------------------------------------------------

  private setRetired(
    tenant: TenantContext,
    actor: AuthenticatedUser,
    id: string,
    retired: boolean,
  ) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const before = await this.find(tx, id, true);
      if (Boolean(before.retiredAt) === retired) return before;
      if (retired) {
        const [upcoming] = await tx
          .select({ reference: bookings.reference })
          .from(bookings)
          .where(
            and(
              eq(bookings.vehicleId, id),
              eq(bookings.status, "confirmed"),
              gt(bookings.endsAt, sql`now()`),
            ),
          )
          .limit(1);
        if (upcoming) {
          throw new ConflictException({
            code: "VEHICLE_HAS_BOOKINGS",
            message: `Ce véhicule a des réservations à venir (dont ${upcoming.reference}) : annulez-les ou changez de véhicule avant de le retirer.`,
          });
        }
      }
      const [after] = await tx
        .update(vehicles)
        .set({ retiredAt: retired ? sql`now()` : null, updatedAt: sql`now()` })
        .where(eq(vehicles.id, id))
        .returning(vehicleWithCover());
      await this.audit(
        tx,
        tenant,
        actor,
        retired ? "vehicle.retire" : "vehicle.reinstate",
        id,
        { retiredAt: before.retiredAt },
        { retiredAt: after!.retiredAt },
      );
      return after!;
    });
  }

  private async find(tx: Transaction, id: string, lock = false): Promise<Vehicle> {
    const query = tx.select(vehicleWithCover()).from(vehicles).where(eq(vehicles.id, id));
    const [row] = lock ? await query.for("update") : await query;
    if (!row) throw new NotFoundException({ code: "NOT_FOUND", message: "Véhicule introuvable." });
    return row;
  }

  private async audit(
    tx: Transaction,
    tenant: TenantContext,
    actor: AuthenticatedUser,
    action: string,
    entityId: string,
    before: unknown,
    after: unknown,
  ) {
    await tx.insert(auditLogs).values({
      organizationId: tenant.organizationId,
      actorUserId: actor.id,
      action,
      entityType: "vehicle",
      entityId,
      before,
      after,
    });
  }
}
