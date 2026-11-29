/**
 * Schéma de la base de données Locauto.
 *
 * Règles de modélisation (voir docs/adr) :
 * - toute table « métier » porte un `organization_id` et est protégée par la Row-Level Security ;
 * - les montants seront stockés en centimes (entiers), jamais en nombres à virgule ;
 * - les dates sont des `timestamptz` (stockées en UTC).
 *
 * Les contraintes que Drizzle ne sait pas exprimer (contrainte d'exclusion, politiques RLS)
 * sont écrites en SQL dans la migration `0001_rls_and_availability.sql`.
 */
import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/** Plage de dates PostgreSQL `tstzrange`, manipulée sous forme de texte, ex. `[2026-12-01 10:00+00,2026-12-03 10:00+00)`. */
export const tstzrange = customType<{ data: string; driverData: string }>({
  dataType() {
    return "tstzrange";
  },
});

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Identité et organisations
// ---------------------------------------------------------------------------

export const organizationType = pgEnum("organization_type", [
  "individual",
  "agency",
  "company",
  "network",
]);

export const membershipRole = pgEnum("membership_role", [
  "owner",
  "manager",
  "agent",
  "accountant",
]);

/** Un loueur. Un particulier est une organisation à un seul membre. */
export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  type: organizationType("type").notNull(),
  name: text("name").notNull(),
  legalName: text("legal_name"),
  siret: text("siret"),
  timezone: text("timezone").notNull().default("Europe/Paris"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Un compte utilisateur, global à la plateforme (client et/ou membre d'organisations). */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    passwordHash: text("password_hash"),
    firstName: text("first_name"),
    lastName: text("last_name"),
    phone: text("phone"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_unique").on(sql`lower(${t.email})`)],
);

/** Appartenance d'un utilisateur à une organisation, avec son rôle. */
export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: membershipRole("role").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("memberships_org_user_unique").on(t.organizationId, t.userId),
    index("memberships_user_idx").on(t.userId),
  ],
);

// ---------------------------------------------------------------------------
// Flotte (version minimale : le module Flotte complétera la fiche véhicule)
// ---------------------------------------------------------------------------

export const vehicles = pgTable(
  "vehicles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    registration: text("registration").notNull(),
    make: text("make").notNull(),
    model: text("model").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("vehicles_org_registration_unique").on(t.organizationId, t.registration)],
);

// ---------------------------------------------------------------------------
// Disponibilités : la table qui empêche les doubles réservations
// ---------------------------------------------------------------------------

export const availabilityBlockKind = pgEnum("availability_block_kind", [
  "booking",
  "maintenance",
  "unavailable",
]);

/**
 * Période pendant laquelle un véhicule est occupé.
 * Deux blocages actifs d'un même véhicule ne peuvent pas se chevaucher :
 * c'est garanti par une contrainte d'exclusion PostgreSQL (voir migration 0001).
 */
export const availabilityBlocks = pgTable(
  "availability_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    vehicleId: uuid("vehicle_id")
      .notNull()
      .references(() => vehicles.id, { onDelete: "cascade" }),
    kind: availabilityBlockKind("kind").notNull(),
    period: tstzrange("period").notNull(),
    active: boolean("active").notNull().default(true),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("availability_blocks_vehicle_idx").on(t.vehicleId)],
);

// ---------------------------------------------------------------------------
// Journal d'audit (ajout seul)
// ---------------------------------------------------------------------------

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id, {
      onDelete: "cascade",
    }),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    createdAt: createdAt(),
  },
  (t) => [index("audit_logs_org_created_idx").on(t.organizationId, t.createdAt)],
);
