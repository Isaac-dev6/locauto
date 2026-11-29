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

/** Contenu binaire PostgreSQL `bytea`, manipulé en `Buffer`. */
export const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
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
  /** Suspendue par l'équipe Locauto : plus aucun membre n'accède à l'espace pro (voir docs/adr/0012-administration.md). */
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  /** Motif interne de la suspension, visible de l'équipe Locauto seulement. */
  suspensionReason: text("suspension_reason"),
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

/**
 * Membres de l'équipe Locauto ayant accès au back-office d'administration.
 * Table globale (pas d'organisation) : on n'y entre qu'en ligne de commande (`pnpm admin grant`).
 */
export const platformAdmins = pgTable("platform_admins", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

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

/** Formats de photo acceptés (vérifiés aussi sur le contenu du fichier, côté API). */
export const VEHICLE_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
/** Taille maximale d'une photo : 3 Mo. Le navigateur réduit les photos avant l'envoi. */
export const VEHICLE_PHOTO_MAX_BYTES = 3 * 1024 * 1024;
/** Nombre maximal de photos par véhicule. */
export const VEHICLE_PHOTO_MAX_COUNT = 12;

/**
 * Photo d'un véhicule, stockée dans la base (ADR 0016). La photo de position 0 est la photo
 * principale : elle remplace le dessin dans la flotte, l'accueil et le planning.
 */
export const vehiclePhotos = pgTable(
  "vehicle_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    vehicleId: uuid("vehicle_id").notNull(),
    contentType: text("content_type").notNull(),
    byteSize: integer("byte_size").notNull(),
    data: bytea("data").notNull(),
    position: smallint("position").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("vehicle_photos_vehicle_idx").on(t.vehicleId, t.position),
    check(
      "vehicle_photos_content_type",
      sql`${t.contentType} in ('image/jpeg', 'image/png', 'image/webp')`,
    ),
    check(
      "vehicle_photos_size",
      sql`${t.byteSize} between 1 and ${sql.raw(String(VEHICLE_PHOTO_MAX_BYTES))} and octet_length(${t.data}) = ${t.byteSize}`,
    ),
    check("vehicle_photos_position_positive", sql`${t.position} >= 0`),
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
    /** Réservation à l'origine du blocage (obligatoire si `kind = 'booking'`, interdit sinon). */
    bookingId: uuid("booking_id"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("availability_blocks_vehicle_idx").on(t.vehicleId),
    uniqueIndex("availability_blocks_booking_unique").on(t.bookingId),
    check(
      "availability_blocks_booking_kind",
      sql`(${t.kind} = 'booking') = (${t.bookingId} is not null)`,
    ),
  ],
);

// ---------------------------------------------------------------------------
// Réservations — voir docs/adr/0011-reservations.md
// ---------------------------------------------------------------------------

export const bookingStatus = pgEnum("booking_status", ["confirmed", "cancelled"]);

/** Manière dont le client récupère le véhicule. Chaque agence choisit les modes qu'elle propose. */
export const handoverMode = pgEnum("handover_mode", ["agency", "delivery", "self_service"]);

/**
 * Réservation d'un véhicule précis par un client, sur une plage [départ, retour).
 * L'occupation du véhicule est portée par un `availability_blocks` lié : c'est la contrainte
 * d'exclusion de cette table qui interdit deux réservations qui se chevauchent.
 * Le code (`reference`) est unique sur toute la plateforme et sert à reconnaître la réservation.
 */
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    reference: text("reference").notNull(),
    vehicleId: uuid("vehicle_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
    status: bookingStatus("status").notNull().default("confirmed"),
    handoverMode: handoverMode("handover_mode").notNull().default("agency"),
    deliveryAddress: text("delivery_address"),
    /** Prix de la location convenu avec le client, en centimes TTC. */
    rentalPriceCents: integer("rental_price_cents").notNull(),
    /** Frais de livraison facturés au client, en centimes TTC (0 hors livraison). */
    deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
    notes: text("notes"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("bookings_reference_unique").on(t.reference),
    index("bookings_org_starts_idx").on(t.organizationId, t.startsAt),
    index("bookings_vehicle_idx").on(t.vehicleId),
    index("bookings_customer_idx").on(t.customerId),
    check("bookings_period_valid", sql`${t.endsAt} > ${t.startsAt}`),
    check("bookings_reference_format", sql`${t.reference} ~ '^[A-Z0-9]{4}-[A-Z0-9]{4}$'`),
    check("bookings_rental_price_positive", sql`${t.rentalPriceCents} >= 0`),
    check("bookings_delivery_fee_positive", sql`${t.deliveryFeeCents} >= 0`),
    check(
      "bookings_delivery_address",
      sql`(${t.handoverMode} = 'delivery') = (${t.deliveryAddress} is not null)`,
    ),
    check(
      "bookings_delivery_fee_only_for_delivery",
      sql`${t.handoverMode} = 'delivery' or ${t.deliveryFeeCents} = 0`,
    ),
    check(
      "bookings_cancelled_consistent",
      sql`(${t.status} = 'cancelled') = (${t.cancelledAt} is not null)`,
    ),
  ],
);

/**
 * Réglages de réservation d'une agence : modes de remise proposés et frais de livraison par défaut.
 * Une ligne au plus par organisation ; en son absence, les valeurs par défaut s'appliquent.
 */
export const bookingSettings = pgTable(
  "booking_settings",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organizations.id, { onDelete: "cascade" }),
    handoverAgency: boolean("handover_agency").notNull().default(true),
    handoverDelivery: boolean("handover_delivery").notNull().default(false),
    handoverSelfService: boolean("handover_self_service").notNull().default(false),
    deliveryFeeCents: integer("delivery_fee_cents").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("booking_settings_delivery_fee_positive", sql`${t.deliveryFeeCents} >= 0`),
    check(
      "booking_settings_one_mode",
      sql`${t.handoverAgency} or ${t.handoverDelivery} or ${t.handoverSelfService}`,
    ),
  ],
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
