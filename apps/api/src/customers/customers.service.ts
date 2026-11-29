import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, ilike, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import {
  auditLogs,
  bookings,
  customers,
  withTenant,
  type DbHandle,
  type Transaction,
} from "@locauto/db";
import { DB } from "../database/database.module.js";
import type { AuthenticatedUser } from "../identity/identity.service.js";
import type { TenantContext } from "../organizations/tenant.guard.js";
import type { CreateCustomerInput, ListCustomersQuery, UpdateCustomerInput } from "./schemas.js";

export type Customer = typeof customers.$inferSelect;

/** Nombre maximum de résultats par recherche ; la pagination viendra si une agence le justifie. */
export const CUSTOMER_LIST_LIMIT = 200;

/** Échappe %, _ et \ pour une recherche « contient » sans joker involontaire. */
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/**
 * Clients d'une agence. Données personnelles : le journal d'audit n'enregistre que les noms
 * des champs modifiés, jamais leurs valeurs, pour qu'un effacement soit réellement complet.
 */
@Injectable()
export class CustomersService {
  constructor(@Inject(DB) private readonly handle: DbHandle) {}

  private get db() {
    return this.handle.db;
  }

  list(tenant: TenantContext, query: ListCustomersQuery): Promise<Customer[]> {
    const filters: SQL[] = [];
    if (query.status === "active") filters.push(isNull(customers.archivedAt));
    if (query.status === "archived") filters.push(isNotNull(customers.archivedAt));
    if (query.q) {
      const pattern = likePattern(query.q);
      const digits = query.q.replace(/[\s.()-]/g, "");
      const search = or(
        ilike(customers.lastName, pattern),
        ilike(customers.firstName, pattern),
        ilike(sql`${customers.firstName} || ' ' || ${customers.lastName}`, pattern),
        ilike(sql`${customers.lastName} || ' ' || ${customers.firstName}`, pattern),
        ilike(customers.companyName, pattern),
        ilike(customers.email, pattern),
        ...(/^\+?\d{2,}$/.test(digits) ? [ilike(customers.phone, likePattern(digits))] : []),
      );
      if (search) filters.push(search);
    }
    return withTenant(this.db, tenant.organizationId, (tx) =>
      tx
        .select()
        .from(customers)
        .where(and(...filters))
        .orderBy(asc(customers.lastName), asc(customers.firstName))
        .limit(CUSTOMER_LIST_LIMIT),
    );
  }

  get(tenant: TenantContext, id: string): Promise<Customer> {
    return withTenant(this.db, tenant.organizationId, (tx) => this.find(tx, id));
  }

  create(tenant: TenantContext, actor: AuthenticatedUser, input: CreateCustomerInput) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const [created] = await tx
        .insert(customers)
        .values({ ...input, organizationId: tenant.organizationId })
        .returning();
      await this.audit(tx, tenant, actor, "customer.create", created!.id, null);
      return created!;
    });
  }

  update(tenant: TenantContext, actor: AuthenticatedUser, id: string, input: UpdateCustomerInput) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      await this.find(tx, id, true);
      const [after] = await tx
        .update(customers)
        .set({ ...input, updatedAt: sql`now()` })
        .where(eq(customers.id, id))
        .returning();
      await this.audit(tx, tenant, actor, "customer.update", id, { fields: Object.keys(input) });
      return after!;
    });
  }

  setArchived(tenant: TenantContext, actor: AuthenticatedUser, id: string, archived: boolean) {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      const before = await this.find(tx, id, true);
      if (Boolean(before.archivedAt) === archived) return before;
      const [after] = await tx
        .update(customers)
        .set({ archivedAt: archived ? sql`now()` : null, updatedAt: sql`now()` })
        .where(eq(customers.id, id))
        .returning();
      await this.audit(
        tx,
        tenant,
        actor,
        archived ? "customer.archive" : "customer.restore",
        id,
        null,
      );
      return after!;
    });
  }

  /**
   * Droit à l'effacement (RGPD). Un client sans réservation est supprimé. Un client qui a des
   * réservations est anonymisé : ses réservations restent (historique et obligations comptables),
   * mais plus rien ne permet de l'identifier, y compris les adresses de livraison.
   * Les notes libres des réservations sont aussi effacées, car elles peuvent contenir des données personnelles.
   */
  remove(
    tenant: TenantContext,
    actor: AuthenticatedUser,
    id: string,
  ): Promise<{ outcome: "deleted" | "anonymized" }> {
    return withTenant(this.db, tenant.organizationId, async (tx) => {
      await this.find(tx, id, true);
      const [booking] = await tx
        .select({ id: bookings.id })
        .from(bookings)
        .where(eq(bookings.customerId, id))
        .limit(1);
      if (!booking) {
        await tx.delete(customers).where(eq(customers.id, id));
        await this.audit(tx, tenant, actor, "customer.delete", id, null);
        return { outcome: "deleted" as const };
      }
      await tx
        .update(customers)
        .set({
          firstName: "Client",
          lastName: "anonymisé",
          companyName: null,
          email: null,
          phone: null,
          birthDate: null,
          addressLine: null,
          postalCode: null,
          city: null,
          country: "FR",
          licenseNumber: null,
          licenseIssuedOn: null,
          licenseCountry: null,
          notes: null,
          archivedAt: sql`coalesce(${customers.archivedAt}, now())`,
          updatedAt: sql`now()`,
        })
        .where(eq(customers.id, id));
      await tx
        .update(bookings)
        .set({
          notes: null,
          cancellationReason: null,
          deliveryAddress: sql`case when ${bookings.deliveryAddress} is null then null else 'Adresse effacée' end`,
          updatedAt: sql`now()`,
        })
        .where(eq(bookings.customerId, id));
      await this.audit(tx, tenant, actor, "customer.anonymize", id, null);
      return { outcome: "anonymized" as const };
    });
  }

  // -------------------------------------------------------------------------

  private async find(tx: Transaction, id: string, lock = false): Promise<Customer> {
    const query = tx.select().from(customers).where(eq(customers.id, id));
    const [row] = lock ? await query.for("update") : await query;
    if (!row) throw new NotFoundException({ code: "NOT_FOUND", message: "Client introuvable." });
    return row;
  }

  private async audit(
    tx: Transaction,
    tenant: TenantContext,
    actor: AuthenticatedUser,
    action: string,
    entityId: string,
    after: unknown,
  ) {
    await tx.insert(auditLogs).values({
      organizationId: tenant.organizationId,
      actorUserId: actor.id,
      action,
      entityType: "customer",
      entityId,
      before: null,
      after,
    });
  }
}
