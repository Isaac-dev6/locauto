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
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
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

export const vehicleCategory = pgEnum("vehicle_category", [
  "city",
  "compact",
  "sedan",
  "suv",
  "minivan",
  "van",
  "premium",
]);
export const vehicleFuel = pgEnum("vehicle_fuel", [
  "petrol",
  "diesel",
  "hybrid",
  "plugin_hybrid",
  "electric",
  "lpg",
]);
export const vehicleTransmission = pgEnum("vehicle_transmission", ["manual", "automatic"]);

/**
 * Véhicule d'une flotte. Un véhicule n'est jamais supprimé (il porte un historique de locations) :
 * on le retire de la flotte (`retired_at`), et on peut l'y remettre.
 * L'immatriculation est stockée normalisée (majuscules, sans espaces ni tirets).
 */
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
    category: vehicleCategory("category").notNull().default("compact"),
    fuel: vehicleFuel("fuel").notNull().default("petrol"),
    transmission: vehicleTransmission("transmission").notNull().default("manual"),
    seats: smallint("seats").notNull().default(5),
    year: smallint("year"),
    color: text("color"),
    vin: text("vin"),
    mileageKm: integer("mileage_km"),
    notes: text("notes"),
    retiredAt: timestamp("retired_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("vehicles_org_registration_unique").on(t.organizationId, t.registration),
    check("vehicles_seats_range", sql`${t.seats} between 1 and 9`),
    check("vehicles_year_range", sql`${t.year} is null or ${t.year} between 1950 and 2100`),
    check("vehicles_mileage_positive", sql`${t.mileageKm} is null or ${t.mileageKm} >= 0`),
    check("vehicles_registration_format", sql`${t.registration} ~ '^[A-Z0-9]{2,12}$'`),
  ],
);

// ---------------------------------------------------------------------------
// Clients (CRM) — données personnelles : voir docs/adr/0010-clients.md
// ---------------------------------------------------------------------------

/**
 * Client d'une agence (particulier, ou contact d'une entreprise cliente).
 * Les dates de naissance et de permis sont des dates calendaires (`date`), sans heure ni fuseau.
 * Un client n'est jamais visible d'une autre agence, même s'il loue chez les deux.
 */
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    companyName: text("company_name"),
    email: text("email"),
    phone: text("phone"),
    birthDate: date("birth_date"),
    addressLine: text("address_line"),
    postalCode: text("postal_code"),
    city: text("city"),
    country: text("country").notNull().default("FR"),
    licenseNumber: text("license_number"),
    licenseIssuedOn: date("license_issued_on"),
    licenseCountry: text("license_country"),
    notes: text("notes"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("customers_org_name_idx").on(t.organizationId, t.lastName, t.firstName),
    check("customers_country_iso", sql`${t.country} ~ '^[A-Z]{2}$'`),
    check(
      "customers_license_country_iso",
      sql`${t.licenseCountry} is null or ${t.licenseCountry} ~ '^[A-Z]{2}$'`,
    ),
  ],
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

// ---------------------------------------------------------------------------
// Authentification (tables globales, gérées uniquement par le module Identité)
// ---------------------------------------------------------------------------

/** Session de connexion. Seul le hachage SHA-256 du jeton est stocké : une fuite de la base ne permet pas de se connecter. */
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    activeOrganizationId: uuid("active_organization_id").references(() => organizations.id, {
      onDelete: "set null",
    }),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("sessions_token_hash_unique").on(t.tokenHash),
    index("sessions_user_idx").on(t.userId),
  ],
);

export const authTokenPurpose = pgEnum("auth_token_purpose", [
  "email_verification",
  "password_reset",
]);

/** Jeton à usage unique envoyé par e-mail (vérification d'adresse, réinitialisation de mot de passe). */
export const authTokens = pgTable(
  "auth_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: authTokenPurpose("purpose").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auth_tokens_token_hash_unique").on(t.tokenHash),
    index("auth_tokens_user_purpose_idx").on(t.userId, t.purpose),
  ],
);

/** Tentatives de connexion, pour limiter les essais de mot de passe (partagé entre tous les serveurs). */
export const loginAttempts = pgTable(
  "login_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    ip: text("ip"),
    succeeded: boolean("succeeded").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("login_attempts_email_created_idx").on(sql`lower(${t.email})`, t.createdAt)],
);

// ---------------------------------------------------------------------------
// Invitations (table globale : l'invité n'appartient pas encore à l'organisation)
// ---------------------------------------------------------------------------

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: membershipRole("role").notNull(),
    tokenHash: text("token_hash").notNull(),
    invitedByUserId: uuid("invited_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("invitations_token_hash_unique").on(t.tokenHash),
    index("invitations_org_idx").on(t.organizationId),
  ],
);
