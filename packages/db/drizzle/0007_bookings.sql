CREATE TYPE "public"."booking_status" AS ENUM('confirmed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."handover_mode" AS ENUM('agency', 'delivery', 'self_service');--> statement-breakpoint
CREATE TABLE "booking_settings" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"handover_agency" boolean DEFAULT true NOT NULL,
	"handover_delivery" boolean DEFAULT false NOT NULL,
	"handover_self_service" boolean DEFAULT false NOT NULL,
	"delivery_fee_cents" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_settings_delivery_fee_positive" CHECK ("booking_settings"."delivery_fee_cents" >= 0),
	CONSTRAINT "booking_settings_one_mode" CHECK ("booking_settings"."handover_agency" or "booking_settings"."handover_delivery" or "booking_settings"."handover_self_service")
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"reference" text NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "booking_status" DEFAULT 'confirmed' NOT NULL,
	"handover_mode" "handover_mode" DEFAULT 'agency' NOT NULL,
	"delivery_address" text,
	"rental_price_cents" integer NOT NULL,
	"delivery_fee_cents" integer DEFAULT 0 NOT NULL,
	"notes" text,
	"cancelled_at" timestamp with time zone,
	"cancellation_reason" text,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookings_period_valid" CHECK ("bookings"."ends_at" > "bookings"."starts_at"),
	CONSTRAINT "bookings_reference_format" CHECK ("bookings"."reference" ~ '^[A-Z0-9]{4}-[A-Z0-9]{4}$'),
	CONSTRAINT "bookings_rental_price_positive" CHECK ("bookings"."rental_price_cents" >= 0),
	CONSTRAINT "bookings_delivery_fee_positive" CHECK ("bookings"."delivery_fee_cents" >= 0),
	CONSTRAINT "bookings_delivery_address" CHECK (("bookings"."handover_mode" = 'delivery') = ("bookings"."delivery_address" is not null)),
	CONSTRAINT "bookings_delivery_fee_only_for_delivery" CHECK ("bookings"."handover_mode" = 'delivery' or "bookings"."delivery_fee_cents" = 0),
	CONSTRAINT "bookings_cancelled_consistent" CHECK (("bookings"."status" = 'cancelled') = ("bookings"."cancelled_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "availability_blocks" ADD COLUMN "booking_id" uuid;--> statement-breakpoint
ALTER TABLE "booking_settings" ADD CONSTRAINT "booking_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookings_reference_unique" ON "bookings" USING btree ("reference");--> statement-breakpoint
CREATE INDEX "bookings_org_starts_idx" ON "bookings" USING btree ("organization_id","starts_at");--> statement-breakpoint
CREATE INDEX "bookings_vehicle_idx" ON "bookings" USING btree ("vehicle_id");--> statement-breakpoint
CREATE INDEX "bookings_customer_idx" ON "bookings" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "availability_blocks_booking_unique" ON "availability_blocks" USING btree ("booking_id");--> statement-breakpoint
ALTER TABLE "availability_blocks" ADD CONSTRAINT "availability_blocks_booking_kind" CHECK (("availability_blocks"."kind" = 'booking') = ("availability_blocks"."booking_id" is not null));