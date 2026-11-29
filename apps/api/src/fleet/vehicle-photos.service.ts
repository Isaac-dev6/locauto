import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from "@nestjs/common";
import { and, asc, eq, lt, sql } from "drizzle-orm";
import {
  auditLogs,
  vehiclePhotos,
  vehicles,
  withTenant,
  VEHICLE_PHOTO_MAX_BYTES,
  VEHICLE_PHOTO_MAX_COUNT,
  type DbHandle,
  type Transaction,
} from "@locauto/db";
import { DB } from "../database/database.module.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import type { TenantContext } from "../organizations/tenant.guard.js";

export type PhotoType = "image/jpeg" | "image/png" | "image/webp";

export interface VehiclePhoto {
  id: string;
  contentType: string;
  byteSize: number;
  position: number;
  createdAt: Date;
}

/**
 * Reconnaît le format d'une image d'après ses premiers octets, sans se fier à l'extension ni à
 * l'en-tête envoyé par le navigateur. Renvoie `null` pour tout autre contenu.
 */
export function detectPhotoType(data: Buffer): PhotoType | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    return "image/jpeg";
  }
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (data.length >= 8 && png.every((b, i) => data[i] === b)) return "image/png";
  if (
    data.length >= 12 &&
    data.toString("ascii", 0, 4) === "RIFF" &&
    data.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

const photoColumns = {
  id: vehiclePhotos.id,
  contentType: vehiclePhotos.contentType,
  byteSize: vehiclePhotos.byteSize,
  position: vehiclePhotos.position,
  createdAt: vehiclePhotos.createdAt,
};

const PHOTO_NOT_FOUND = { code: "NOT_FOUND", message: "Photo introuvable." };

/**
 * Photos des véhicules, stockées dans PostgreSQL (ADR 0016). Toutes les requêtes passent par
 * withTenant : une agence ne voit, n'ajoute ni ne supprime jamais les photos d'une autre.
 */
@Injectable()
export class VehiclePhotosService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  private get db() {
    return this.handle.db;
  }

  list(tenant: TenantContext, vehicleId: string): Promise<VehiclePhoto[]> {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      await this.findVehicle(tx, vehicleId);
      return this.listIn(tx, vehicleId);
    });
  }

  async add(
    tenant: TenantContext,
    actor: AuthenticatedUser,
    vehicleId: string,
    data: unknown,
  ): Promise<VehiclePhoto> {
    const bytes = Buffer.isBuffer(data) ? data : null;
    const contentType = bytes ? detectPhotoType(bytes) : null;
    if (!bytes || !contentType) {
      throw new UnsupportedMediaTypeException({
        code: "UNSUPPORTED_PHOTO",
        message: "Ce fichier n'est pas une photo JPEG, PNG ou WebP.",
      });
    }
    if (bytes.length > VEHICLE_PHOTO_MAX_BYTES) throw tooLarge();
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      // Le verrou sur le véhicule sérialise les ajouts simultanés : la limite ne peut pas être dépassée.
      await this.findVehicle(tx, vehicleId, true);
      const [stats] = await tx
        .select({
          count: sql<number>`count(*)::int`,
          next: sql<number>`coalesce(max(${vehiclePhotos.position}) + 1, 0)::int`,
        })
        .from(vehiclePhotos)
        .where(eq(vehiclePhotos.vehicleId, vehicleId));
      if (stats!.count >= VEHICLE_PHOTO_MAX_COUNT) {
        throw new ConflictException({
          code: "PHOTO_LIMIT",
          message: `${VEHICLE_PHOTO_MAX_COUNT} photos au maximum par véhicule : supprimez-en une pour en ajouter une autre.`,
        });
      }
      const [created] = await tx
        .insert(vehiclePhotos)
        .values({
          organizationId: tenant.organizationId,
          vehicleId,
          contentType,
          byteSize: bytes.length,
          data: bytes,
          position: stats!.next,
        })
        .returning(photoColumns);
      await this.audit(tx, tenant, actor, "vehicle.photo.add", vehicleId, null, {
        photoId: created!.id,
        contentType,
        byteSize: bytes.length,
      });
      return created!;
    });
  }

  async content(tenant: TenantContext, vehicleId: string, photoId: string) {
    const [row] = await withTenant(this.db, tenant.organizationId, (tx) =>
      tx
        .select({ data: vehiclePhotos.data, contentType: vehiclePhotos.contentType })
        .from(vehiclePhotos)
        .where(and(eq(vehiclePhotos.id, photoId), eq(vehiclePhotos.vehicleId, vehicleId))),
    );
    if (!row) throw new NotFoundException(PHOTO_NOT_FOUND);
    return row;
  }

  remove(tenant: TenantContext, actor: AuthenticatedUser, vehicleId: string, photoId: string) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      await this.findVehicle(tx, vehicleId, true);
      const [deleted] = await tx
        .delete(vehiclePhotos)
        .where(and(eq(vehiclePhotos.id, photoId), eq(vehiclePhotos.vehicleId, vehicleId)))
        .returning(photoColumns);
      if (!deleted) throw new NotFoundException(PHOTO_NOT_FOUND);
      await this.audit(
        tx,
        tenant,
        actor,
        "vehicle.photo.delete",
        vehicleId,
        {
          photoId,
          contentType: deleted.contentType,
          byteSize: deleted.byteSize,
        },
        null,
      );
      return this.listIn(tx, vehicleId);
    });
  }

  /** Fait de la photo la photo principale ; les autres gardent leur ordre, derrière elle. */
  makeCover(tenant: TenantContext, actor: AuthenticatedUser, vehicleId: string, photoId: string) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      await this.findVehicle(tx, vehicleId, true);
      const [target] = await tx
        .select(photoColumns)
        .from(vehiclePhotos)
        .where(and(eq(vehiclePhotos.id, photoId), eq(vehiclePhotos.vehicleId, vehicleId)));
      if (!target) throw new NotFoundException(PHOTO_NOT_FOUND);
      const before = (await this.listIn(tx, vehicleId))[0]?.id ?? null;
      await tx
        .update(vehiclePhotos)
        .set({ position: sql`${vehiclePhotos.position} + 1` })
        .where(
          // « + 1 » inclut les éventuelles photos à égalité de position avec la cible.
          and(
            eq(vehiclePhotos.vehicleId, vehicleId),
            lt(vehiclePhotos.position, target.position + 1),
          ),
        );
      await tx.update(vehiclePhotos).set({ position: 0 }).where(eq(vehiclePhotos.id, photoId));
      await this.audit(
        tx,
        tenant,
        actor,
        "vehicle.photo.cover",
        vehicleId,
        { coverPhotoId: before },
        { coverPhotoId: photoId },
      );
      return this.listIn(tx, vehicleId);
    });
  }

  // -------------------------------------------------------------------------

  private listIn(tx: Transaction, vehicleId: string): Promise<VehiclePhoto[]> {
    return tx
      .select(photoColumns)
      .from(vehiclePhotos)
      .where(eq(vehiclePhotos.vehicleId, vehicleId))
      .orderBy(asc(vehiclePhotos.position), asc(vehiclePhotos.createdAt), asc(vehiclePhotos.id));
  }

  private async findVehicle(tx: Transaction, id: string, lock = false) {
    const query = tx.select({ id: vehicles.id }).from(vehicles).where(eq(vehicles.id, id));
    const [row] = lock ? await query.for("update") : await query;
    if (!row) throw new NotFoundException({ code: "NOT_FOUND", message: "Véhicule introuvable." });
    return row;
  }

  private async audit(
    tx: Transaction,
    tenant: TenantContext,
    actor: AuthenticatedUser,
    action: string,
    vehicleId: string,
    before: unknown,
    after: unknown,
  ) {
    await tx.insert(auditLogs).values({
      organizationId: tenant.organizationId,
      actorUserId: actor.id,
      action,
      entityType: "vehicle",
      entityId: vehicleId,
      before,
      after,
    });
  }
}

export function tooLarge() {
  return new PayloadTooLargeException({
    code: "PHOTO_TOO_LARGE",
    message: `Photo trop lourde : ${VEHICLE_PHOTO_MAX_BYTES / 1024 / 1024} Mo au maximum.`,
  });
}
