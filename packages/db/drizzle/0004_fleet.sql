CREATE TYPE "public"."vehicle_category" AS ENUM('city', 'compact', 'sedan', 'suv', 'minivan', 'van', 'premium');--> statement-breakpoint
CREATE TYPE "public"."vehicle_fuel" AS ENUM('petrol', 'diesel', 'hybrid', 'plugin_hybrid', 'electric', 'lpg');--> statement-breakpoint
CREATE TYPE "public"."vehicle_transmission" AS ENUM('manual', 'automatic');--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "category" "vehicle_category" DEFAULT 'compact' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "fuel" "vehicle_fuel" DEFAULT 'petrol' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "transmission" "vehicle_transmission" DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "seats" smallint DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "year" smallint;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "color" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "vin" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "mileage_km" integer;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "vehicles" ADD COLUMN "retired_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_seats_range" CHECK ("vehicles"."seats" between 1 and 9);--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_year_range" CHECK ("vehicles"."year" is null or "vehicles"."year" between 1950 and 2100);--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_mileage_positive" CHECK ("vehicles"."mileage_km" is null or "vehicles"."mileage_km" >= 0);--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_registration_format" CHECK ("vehicles"."registration" ~ '^[A-Z0-9]{2,12}$');