import { randomInt } from "node:crypto";
import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  auditLogs,
  availabilityBlocks,
  bookingSettings,
  bookings,
  customers,
  isExclusionViolation,
  isUniqueViolation,
  vehicles,
  withTenant,
  type DbHandle,
  type Transaction,
} from "@locauto/db";
import { likePattern } from "../common/like-pattern.js";
import { DB } from "../database/database.module.js";
import { coverPhotoId } from "../fleet/cover-photo.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import type { TenantContext } from "../organizations/tenant.guard.js";
import type {
  AvailableVehiclesQuery,
  DashboardRange,
  BookingSettingsInput,
  CancelBookingInput,
  CreateBlockInput,
  CreateBookingInput,
  HandoverMode,
  ListBookingsQuery,
  PlanningQuery,
  UpdateBookingInput,
} from "./schemas.js";

type BookingRow = typeof bookings.$inferSelect;
type VehicleRow = typeof vehicles.$inferSelect;
export type BookingSettings = Omit<typeof bookingSettings.$inferSelect, "updatedAt">;

/** Nombre maximum de réservations renvoyées par liste ; la pagination viendra avec le volume. */
export const BOOKING_LIST_LIMIT = 500;

/** Alphabet des codes de réservation : sans 0/O, 1/I/L, 2/Z, 5/S, 8/B, pour être lu au téléphone. */
const REFERENCE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";

/** Code lisible de 8 caractères, ex. « K7MP-QX3A » (≈ 1,5 × 10¹¹ combinaisons). */
export function generateReference(): string {
  const pick = () => REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  const part = () => Array.from({ length: 4 }, pick).join("");
  return `${part()}-${part()}`;
}

const DEFAULT_SETTINGS = {
  handoverAgency: true,
  handoverDelivery: false,
  handoverSelfService: false,
  deliveryFeeCents: 0,
};

const MODE_ENABLED: Record<HandoverMode, keyof typeof DEFAULT_SETTINGS> = {
  agency: "handoverAgency",
  delivery: "handoverDelivery",
  self_service: "handoverSelfService",
};

const invalid = (field: string, message: string) =>
  new UnprocessableEntityException({
    code: "VALIDATION_FAILED",
    message: "Certains champs sont invalides.",
    details: [{ field, message }],
  });

/** Plage PostgreSQL semi-ouverte [début, fin). */
const period = (start: Date, end: Date) => `[${start.toISOString()},${end.toISOString()})`;

/** Colonnes renvoyées pour une réservation : la réservation, son véhicule et son client. */
const bookingColumns = {
  booking: bookings,
  vehicle: {
    id: vehicles.id,
    registration: vehicles.registration,
    make: vehicles.make,
    model: vehicles.model,
    category: vehicles.category,
    color: vehicles.color,
    coverPhotoId: coverPhotoId(),
  },
  customer: {
    id: customers.id,
    firstName: customers.firstName,
    lastName: customers.lastName,
    companyName: customers.companyName,
    email: customers.email,
    phone: customers.phone,
  },
};

type JoinedBooking = {
  booking: BookingRow;
  vehicle: {
    id: string;
    registration: string;
    make: string;
    model: string;
    category: VehicleRow["category"];
    color: string | null;
    coverPhotoId: string | null;
  };
  customer: {
    id: string;
    firstName: string;
    lastName: string;
    companyName: string | null;
    email: string | null;
    phone: string | null;
  };
};

export type Booking = BookingRow & {
  totalCents: number;
  vehicle: JoinedBooking["vehicle"];
  customer: JoinedBooking["customer"];
};

const toBooking = ({ booking, vehicle, customer }: JoinedBooking): Booking => ({
  ...booking,
  totalCents: booking.rentalPriceCents + booking.deliveryFeeCents,
  vehicle,
  customer,
});

/**
 * Réservations manuelles et indisponibilités des véhicules.
 * L'occupation d'un véhicule passe toujours par `availability_blocks` : la contrainte d'exclusion
 * de PostgreSQL refuse deux occupations qui se chevauchent, même sous accès concurrents.
 * Aucune opération ne déclenche de paiement : les montants sont ceux convenus avec le client.
 */
@Injectable()
export class BookingsService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  private get db() {
    return this.handle.db;
  }

  // --- Réglages -------------------------------------------------------------

  getSettings(tenant: TenantContext): Promise<BookingSettings> {
    return withTenant(this.db, tenant.organizationId, (tx) => this.settings(tx, tenant));
  }

  updateSettings(tenant: TenantContext, actor: AuthenticatedUser, input: BookingSettingsInput) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const before = await this.settings(tx, tenant);
      const values = { organizationId: tenant.organizationId, ...input };
      await tx
        .insert(bookingSettings)
        .values(values)
        .onConflictDoUpdate({
          target: bookingSettings.organizationId,
          set: { ...input, updatedAt: sql`now()` },
        });
      await this.audit(tx, tenant, actor, "booking_settings.update", "organization", null, {
        before,
        after: values,
      });
      return values;
    });
  }

  // --- Réservations ---------------------------------------------------------

  list(tenant: TenantContext, query: ListBookingsQuery): Promise<Booking[]> {
    const filters: SQL[] = [];
    if (query.scope === "upcoming") {
      filters.push(eq(bookings.status, "confirmed"), gt(bookings.endsAt, sql`now()`));
    } else if (query.scope === "past") {
      filters.push(eq(bookings.status, "confirmed"), lte(bookings.endsAt, sql`now()`));
    } else if (query.scope === "cancelled") {
      filters.push(eq(bookings.status, "cancelled"));
    }
    if (query.vehicleId) filters.push(eq(bookings.vehicleId, query.vehicleId));
    if (query.customerId) filters.push(eq(bookings.customerId, query.customerId));
    if (query.q) {
      const pattern = likePattern(query.q);
      const plate = query.q.toUpperCase().replace(/[^A-Z0-9]/g, "");
      const search = or(
        ilike(bookings.reference, pattern),
        ilike(sql`${customers.firstName} || ' ' || ${customers.lastName}`, pattern),
        ilike(sql`${customers.lastName} || ' ' || ${customers.firstName}`, pattern),
        ilike(customers.companyName, pattern),
        ...(plate.length >= 2 ? [ilike(vehicles.registration, likePattern(plate))] : []),
      );
      if (search) filters.push(search);
    }
    const order = query.scope === "upcoming" ? [asc(bookings.startsAt)] : [desc(bookings.startsAt)];
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const rows = await tx
        .select(bookingColumns)
        .from(bookings)
        .innerJoin(vehicles, eq(vehicles.id, bookings.vehicleId))
        .innerJoin(customers, eq(customers.id, bookings.customerId))
        .where(and(...filters))
        .orderBy(...order)
        .limit(BOOKING_LIST_LIMIT);
      return rows.map(toBooking);
    });
  }

  get(tenant: TenantContext, id: string): Promise<Booking> {
    return withTenant(this.db, tenant.organizationId, (tx) => this.find(tx, id));
  }

  /** Véhicules actifs libres sur toute la plage demandée. */
  availableVehicles(tenant: TenantContext, query: AvailableVehiclesQuery) {
    const range = period(query.startsAt, query.endsAt);
    return withTenant(this.db, tenant.organizationId, (tx) =>
      tx
        .select({
          id: vehicles.id,
          registration: vehicles.registration,
          make: vehicles.make,
          model: vehicles.model,
          category: vehicles.category,
          transmission: vehicles.transmission,
          seats: vehicles.seats,
          color: vehicles.color,
          fuel: vehicles.fuel,
          coverPhotoId: coverPhotoId(),
        })
        .from(vehicles)
        .where(
          and(
            isNull(vehicles.retiredAt),
            sql`not exists (
              select 1 from ${availabilityBlocks} b
              where b.vehicle_id = ${vehicles.id}
                and b.active
                and b.period && ${range}::tstzrange
                ${query.excludeBookingId ? sql`and b.booking_id is distinct from ${query.excludeBookingId}` : sql``}
            )`,
          ),
        )
        .orderBy(asc(vehicles.make), asc(vehicles.model), asc(vehicles.registration)),
    );
  }

  async create(
    tenant: TenantContext,
    actor: AuthenticatedUser,
    input: CreateBookingInput,
  ): Promise<Booking> {
    // Le code est tiré au hasard : en cas de collision (très improbable), on recommence.
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.tryCreate(tenant, actor, input, generateReference());
      } catch (error) {
        if (isUniqueViolation(error) && attempt < 5) continue;
        throw await this.translateConflict(tenant, error, input.vehicleId, input, null);
      }
    }
  }

  async update(
    tenant: TenantContext,
    actor: AuthenticatedUser,
    id: string,
    input: UpdateBookingInput,
  ): Promise<Booking> {
    try {
      return await withTenant(this.db, tenant.organizationId, async (tx) => {
        const current = await this.find(tx, id, true);
        if (current.status === "cancelled") {
          throw new ConflictException({
            code: "BOOKING_CANCELLED",
            message: "Cette réservation est annulée : elle ne peut plus être modifiée.",
          });
        }
        const startsAt = input.startsAt ?? current.startsAt;
        const endsAt = input.endsAt ?? current.endsAt;
        if (endsAt <= startsAt) throw invalid("endsAt", "Le retour doit être après le départ.");
        const settings = await this.settings(tx, tenant);
        const values = await this.resolve(tx, settings, {
          vehicleId: input.vehicleId ?? current.vehicleId,
          customerId: input.customerId ?? current.customerId,
          handoverMode: input.handoverMode ?? current.handoverMode,
          deliveryAddress:
            input.deliveryAddress !== undefined ? input.deliveryAddress : current.deliveryAddress,
          deliveryFeeCents: input.deliveryFeeCents ?? current.deliveryFeeCents,
          checkVehicle: input.vehicleId !== undefined && input.vehicleId !== current.vehicleId,
          checkCustomer: input.customerId !== undefined && input.customerId !== current.customerId,
          checkMode:
            input.handoverMode !== undefined && input.handoverMode !== current.handoverMode,
        });
        await tx
          .update(bookings)
          .set({
            ...values,
            startsAt,
            endsAt,
            rentalPriceCents: input.rentalPriceCents ?? current.rentalPriceCents,
            notes: input.notes !== undefined ? input.notes : current.notes,
            updatedAt: sql`now()`,
          })
          .where(eq(bookings.id, id));
        await tx
          .update(availabilityBlocks)
          .set({ vehicleId: values.vehicleId, period: period(startsAt, endsAt) })
          .where(eq(availabilityBlocks.bookingId, id));
        await this.audit(tx, tenant, actor, "booking.update", "booking", id, {
          fields: Object.keys(input),
        });
        return this.find(tx, id);
      });
    } catch (error) {
      throw await this.translateConflict(
        tenant,
        error,
        input.vehicleId ?? null,
        { startsAt: input.startsAt, endsAt: input.endsAt },
        id,
      );
    }
  }

  /** Annule la réservation et libère le véhicule. Aucun remboursement n'est déclenché. */
  cancel(tenant: TenantContext, actor: AuthenticatedUser, id: string, input: CancelBookingInput) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const current = await this.find(tx, id, true);
      if (current.status === "cancelled") return current;
      await tx
        .update(bookings)
        .set({
          status: "cancelled",
          cancelledAt: sql`now()`,
          cancellationReason: input.reason ?? null,
          updatedAt: sql`now()`,
        })
        .where(eq(bookings.id, id));
      await tx
        .update(availabilityBlocks)
        .set({ active: false })
        .where(eq(availabilityBlocks.bookingId, id));
      await this.audit(tx, tenant, actor, "booking.cancel", "booking", id, null);
      return this.find(tx, id);
    });
  }

  // --- Planning ---------------------------------------------------------------

  /**
   * Véhicules en service et leurs occupations actives qui touchent la période [from, to) :
   * réservations confirmées, entretiens, indisponibilités.
   */
  planning(tenant: TenantContext, query: PlanningQuery) {
    const range = period(query.from, query.to);
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const fleet = await tx
        .select({
          id: vehicles.id,
          registration: vehicles.registration,
          make: vehicles.make,
          model: vehicles.model,
          category: vehicles.category,
          color: vehicles.color,
          coverPhotoId: coverPhotoId(),
        })
        .from(vehicles)
        .where(isNull(vehicles.retiredAt))
        .orderBy(asc(vehicles.make), asc(vehicles.model), asc(vehicles.registration));
      const rows = await tx
        .select({
          id: availabilityBlocks.id,
          vehicleId: availabilityBlocks.vehicleId,
          kind: availabilityBlocks.kind,
          note: availabilityBlocks.note,
          startsAt: sql<string>`lower(${availabilityBlocks.period})`,
          endsAt: sql<string>`upper(${availabilityBlocks.period})`,
          bookingId: bookings.id,
          reference: bookings.reference,
          handoverMode: bookings.handoverMode,
          customerFirstName: customers.firstName,
          customerLastName: customers.lastName,
        })
        .from(availabilityBlocks)
        .leftJoin(bookings, eq(bookings.id, availabilityBlocks.bookingId))
        .leftJoin(customers, eq(customers.id, bookings.customerId))
        .where(
          and(
            eq(availabilityBlocks.active, true),
            sql`${availabilityBlocks.period} && ${range}::tstzrange`,
          ),
        )
        .orderBy(sql`lower(${availabilityBlocks.period})`);
      return {
        vehicles: fleet,
        blocks: rows.map((r) => ({
          id: r.id,
          vehicleId: r.vehicleId,
          kind: r.kind,
          note: r.note,
          startsAt: new Date(r.startsAt).toISOString(),
          endsAt: new Date(r.endsAt).toISOString(),
          booking: r.bookingId
            ? {
                id: r.bookingId,
                reference: r.reference!,
                handoverMode: r.handoverMode!,
                customerName: `${r.customerFirstName} ${r.customerLastName}`,
              }
            : null,
        })),
      };
    });
  }

  // --- Tableau de bord --------------------------------------------------------

  /** Départs et retours de la journée, et véhicules actuellement en location. */
  today(tenant: TenantContext, range: DashboardRange) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const select = () =>
        tx
          .select(bookingColumns)
          .from(bookings)
          .innerJoin(vehicles, eq(vehicles.id, bookings.vehicleId))
          .innerJoin(customers, eq(customers.id, bookings.customerId));
      const confirmed = eq(bookings.status, "confirmed");
      const departures = await select()
        .where(and(confirmed, gte(bookings.startsAt, range.from), lt(bookings.startsAt, range.to)))
        .orderBy(asc(bookings.startsAt));
      const returns = await select()
        .where(and(confirmed, gte(bookings.endsAt, range.from), lt(bookings.endsAt, range.to)))
        .orderBy(asc(bookings.endsAt));
      const [onRent] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(bookings)
        .where(and(confirmed, lte(bookings.startsAt, sql`now()`), gt(bookings.endsAt, sql`now()`)));
      const [fleet] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(vehicles)
        .where(isNull(vehicles.retiredAt));
      return {
        departures: departures.map(toBooking),
        returns: returns.map(toBooking),
        onRentCount: onRent!.count,
        fleetSize: fleet!.count,
      };
    });
  }

  /**
   * Indicateurs d'une période (en pratique, le mois) :
   * - montant réservé : total des réservations confirmées dont le départ tombe dans la période
   *   (montant convenu, pas un encaissement) ;
   * - taux d'occupation : heures réservées des véhicules en service, rapportées aux heures
   *   disponibles de la flotte sur la période. Entretiens et indisponibilités ne comptent pas.
   */
  stats(tenant: TenantContext, range: DashboardRange) {
    const r = period(range.from, range.to);
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const [money] = await tx
        .select({
          count: sql<number>`count(*)::int`,
          revenueCents: sql<number>`coalesce(sum(${bookings.rentalPriceCents} + ${bookings.deliveryFeeCents}), 0)::int`,
        })
        .from(bookings)
        .where(
          and(
            eq(bookings.status, "confirmed"),
            gte(bookings.startsAt, range.from),
            lt(bookings.startsAt, range.to),
          ),
        );
      const [fleet] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(vehicles)
        .where(isNull(vehicles.retiredAt));
      const [occupied] = await tx
        .execute<{ seconds: string | null }>(
          sql`
        select coalesce(sum(extract(epoch from (upper(b.period * ${r}::tstzrange) - lower(b.period * ${r}::tstzrange)))), 0) as seconds
        from ${availabilityBlocks} b
        join ${vehicles} v on v.id = b.vehicle_id and v.retired_at is null
        where b.active and b.kind = 'booking' and b.period && ${r}::tstzrange
      `,
        )
        .then((res) => res.rows);
      const capacitySeconds = (fleet!.count * (range.to.getTime() - range.from.getTime())) / 1000;
      const occupiedSeconds = Number(occupied?.seconds ?? 0);
      return {
        bookingCount: money!.count,
        revenueCents: money!.revenueCents,
        fleetSize: fleet!.count,
        /** Entre 0 et 1, ou null s'il n'y a aucun véhicule en service. */
        occupancyRate: capacitySeconds > 0 ? Math.min(1, occupiedSeconds / capacitySeconds) : null,
      };
    });
  }

  // --- Indisponibilités (entretien, immobilisation) --------------------------

  listBlocks(tenant: TenantContext, vehicleId: string) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const rows = await tx
        .select({
          id: availabilityBlocks.id,
          kind: availabilityBlocks.kind,
          note: availabilityBlocks.note,
          startsAt: sql<string>`lower(${availabilityBlocks.period})`,
          endsAt: sql<string>`upper(${availabilityBlocks.period})`,
          bookingId: availabilityBlocks.bookingId,
          bookingReference: bookings.reference,
        })
        .from(availabilityBlocks)
        .leftJoin(bookings, eq(bookings.id, availabilityBlocks.bookingId))
        .where(
          and(
            eq(availabilityBlocks.vehicleId, vehicleId),
            eq(availabilityBlocks.active, true),
            sql`upper(${availabilityBlocks.period}) > now()`,
          ),
        )
        .orderBy(sql`lower(${availabilityBlocks.period})`);
      return rows.map((r) => ({
        ...r,
        startsAt: new Date(r.startsAt).toISOString(),
        endsAt: new Date(r.endsAt).toISOString(),
      }));
    });
  }

  async createBlock(tenant: TenantContext, actor: AuthenticatedUser, input: CreateBlockInput) {
    try {
      return await withTenant(this.db, tenant.organizationId, async (tx) => {
        await this.vehicle(tx, input.vehicleId, false);
        const [created] = await tx
          .insert(availabilityBlocks)
          .values({
            organizationId: tenant.organizationId,
            vehicleId: input.vehicleId,
            kind: input.kind,
            period: period(input.startsAt, input.endsAt),
            note: input.note ?? null,
          })
          .returning({ id: availabilityBlocks.id });
        await this.audit(
          tx,
          tenant,
          actor,
          "availability_block.create",
          "availability_block",
          created!.id,
          {
            kind: input.kind,
            startsAt: input.startsAt,
            endsAt: input.endsAt,
          },
        );
        return {
          id: created!.id,
          kind: input.kind,
          note: input.note ?? null,
          startsAt: input.startsAt.toISOString(),
          endsAt: input.endsAt.toISOString(),
          bookingId: null,
          bookingReference: null,
        };
      });
    } catch (error) {
      throw await this.translateConflict(tenant, error, input.vehicleId, input, null);
    }
  }

  /** Lève une indisponibilité. Celles des réservations se lèvent en annulant la réservation. */
  removeBlock(tenant: TenantContext, actor: AuthenticatedUser, id: string) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const [block] = await tx
        .select()
        .from(availabilityBlocks)
        .where(and(eq(availabilityBlocks.id, id), eq(availabilityBlocks.active, true)))
        .for("update");
      if (!block) {
        throw new NotFoundException({ code: "NOT_FOUND", message: "Indisponibilité introuvable." });
      }
      if (block.kind === "booking") {
        throw new ConflictException({
          code: "BLOCK_IS_BOOKING",
          message:
            "Ce créneau correspond à une réservation : annulez la réservation pour le libérer.",
        });
      }
      await tx
        .update(availabilityBlocks)
        .set({ active: false })
        .where(eq(availabilityBlocks.id, id));
      await this.audit(
        tx,
        tenant,
        actor,
        "availability_block.remove",
        "availability_block",
        id,
        null,
      );
    });
  }

  // -------------------------------------------------------------------------

  private async tryCreate(
    tenant: TenantContext,
    actor: AuthenticatedUser,
    input: CreateBookingInput,
    reference: string,
  ): Promise<Booking> {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const settings = await this.settings(tx, tenant);
      const values = await this.resolve(tx, settings, {
        vehicleId: input.vehicleId,
        customerId: input.customerId,
        handoverMode: input.handoverMode,
        deliveryAddress: input.deliveryAddress ?? null,
        deliveryFeeCents: input.deliveryFeeCents,
        checkVehicle: true,
        checkCustomer: true,
        checkMode: true,
      });
      const [created] = await tx
        .insert(bookings)
        .values({
          ...values,
          organizationId: tenant.organizationId,
          reference,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          rentalPriceCents: input.rentalPriceCents,
          notes: input.notes ?? null,
          createdBy: actor.id,
        })
        .returning({ id: bookings.id });
      await tx.insert(availabilityBlocks).values({
        organizationId: tenant.organizationId,
        vehicleId: values.vehicleId,
        kind: "booking",
        bookingId: created!.id,
        period: period(input.startsAt, input.endsAt),
      });
      await this.audit(tx, tenant, actor, "booking.create", "booking", created!.id, { reference });
      return this.find(tx, created!.id);
    });
  }

  /** Vérifie véhicule, client et mode de remise, et calcule adresse et frais de livraison. */
  private async resolve(
    tx: Transaction,
    settings: BookingSettings,
    v: {
      vehicleId: string;
      customerId: string;
      handoverMode: HandoverMode;
      deliveryAddress: string | null;
      deliveryFeeCents: number | undefined;
      checkVehicle: boolean;
      checkCustomer: boolean;
      checkMode: boolean;
    },
  ) {
    if (v.checkVehicle) await this.vehicle(tx, v.vehicleId, true);
    if (v.checkCustomer) {
      const [customer] = await tx
        .select({ archivedAt: customers.archivedAt })
        .from(customers)
        .where(eq(customers.id, v.customerId));
      if (!customer) throw invalid("customerId", "Client introuvable.");
      if (customer.archivedAt) {
        throw invalid(
          "customerId",
          "Ce client est archivé : réactivez-le pour lui louer un véhicule.",
        );
      }
    }
    if (v.checkMode && !settings[MODE_ENABLED[v.handoverMode]]) {
      throw invalid(
        "handoverMode",
        "Votre agence ne propose pas ce mode de remise (voir Réglages).",
      );
    }
    if (v.handoverMode !== "delivery") {
      return {
        vehicleId: v.vehicleId,
        customerId: v.customerId,
        handoverMode: v.handoverMode,
        deliveryAddress: null,
        deliveryFeeCents: 0,
      };
    }
    if (!v.deliveryAddress) {
      throw invalid("deliveryAddress", "Indiquez l'adresse de livraison.");
    }
    return {
      vehicleId: v.vehicleId,
      customerId: v.customerId,
      handoverMode: v.handoverMode,
      deliveryAddress: v.deliveryAddress,
      deliveryFeeCents: v.deliveryFeeCents ?? settings.deliveryFeeCents,
    };
  }

  private async vehicle(tx: Transaction, id: string, bookable: boolean) {
    const [vehicle] = await tx
      .select({ retiredAt: vehicles.retiredAt })
      .from(vehicles)
      .where(eq(vehicles.id, id));
    if (!vehicle) throw invalid("vehicleId", "Véhicule introuvable.");
    if (bookable && vehicle.retiredAt) {
      throw invalid("vehicleId", "Ce véhicule est retiré de la flotte.");
    }
  }

  private async settings(tx: Transaction, tenant: TenantContext): Promise<BookingSettings> {
    const [row] = await tx.select().from(bookingSettings);
    if (!row) return { organizationId: tenant.organizationId, ...DEFAULT_SETTINGS };
    return {
      organizationId: row.organizationId,
      handoverAgency: row.handoverAgency,
      handoverDelivery: row.handoverDelivery,
      handoverSelfService: row.handoverSelfService,
      deliveryFeeCents: row.deliveryFeeCents,
    };
  }

  private async find(tx: Transaction, id: string, lock = false): Promise<Booking> {
    const query = tx
      .select(bookingColumns)
      .from(bookings)
      .innerJoin(vehicles, eq(vehicles.id, bookings.vehicleId))
      .innerJoin(customers, eq(customers.id, bookings.customerId))
      .where(eq(bookings.id, id));
    const [row] = lock ? await query.for("update", { of: bookings }) : await query;
    if (!row)
      throw new NotFoundException({ code: "NOT_FOUND", message: "Réservation introuvable." });
    return toBooking(row);
  }

  /**
   * Traduit un refus de la contrainte d'exclusion en 409 lisible, en nommant ce qui occupe déjà
   * le véhicule. Toute autre erreur est renvoyée telle quelle.
   */
  private async translateConflict(
    tenant: TenantContext,
    error: unknown,
    vehicleId: string | null,
    range: { startsAt?: Date; endsAt?: Date },
    bookingId: string | null,
  ): Promise<unknown> {
    if (!isExclusionViolation(error)) return error;
    let what = "une autre occupation";
    try {
      const conflict = await withTenant(this.db, tenant.organizationId, async (tx) => {
        const own = bookingId
          ? (
              await tx
                .select({
                  vehicleId: bookings.vehicleId,
                  startsAt: bookings.startsAt,
                  endsAt: bookings.endsAt,
                })
                .from(bookings)
                .where(eq(bookings.id, bookingId))
            )[0]
          : undefined;
        const vehicle = vehicleId ?? own?.vehicleId;
        const startsAt = range.startsAt ?? own?.startsAt;
        const endsAt = range.endsAt ?? own?.endsAt;
        if (!vehicle || !startsAt || !endsAt) return undefined;
        const r = { startsAt, endsAt };
        const [row] = await tx
          .select({ kind: availabilityBlocks.kind, reference: bookings.reference })
          .from(availabilityBlocks)
          .leftJoin(bookings, eq(bookings.id, availabilityBlocks.bookingId))
          .where(
            and(
              eq(availabilityBlocks.vehicleId, vehicle),
              eq(availabilityBlocks.active, true),
              sql`${availabilityBlocks.period} && ${period(r.startsAt, r.endsAt)}::tstzrange`,
              ...(bookingId
                ? [sql`${availabilityBlocks.bookingId} is distinct from ${bookingId}`]
                : []),
            ),
          )
          .limit(1);
        return row;
      });
      if (conflict?.kind === "booking" && conflict.reference) {
        what = `la réservation ${conflict.reference}`;
      } else if (conflict?.kind === "maintenance") {
        what = "un entretien";
      } else if (conflict?.kind === "unavailable") {
        what = "une indisponibilité";
      }
    } catch {
      // Le message générique suffit si la recherche du conflit échoue.
    }
    return new ConflictException({
      code: "VEHICLE_UNAVAILABLE",
      message: `Ce véhicule est déjà occupé sur cette période (${what}).`,
      details: [{ field: "vehicleId", message: `Déjà occupé sur cette période (${what}).` }],
    });
  }

  private async audit(
    tx: Transaction,
    tenant: TenantContext,
    actor: AuthenticatedUser,
    action: string,
    entityType: string,
    entityId: string | null,
    after: unknown,
  ) {
    await tx.insert(auditLogs).values({
      organizationId: tenant.organizationId,
      actorUserId: actor.id,
      action,
      entityType,
      entityId: entityId ?? tenant.organizationId,
      before: null,
      after,
    });
  }
}
