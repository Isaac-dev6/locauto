CREATE TABLE "vehicle_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"vehicle_id" uuid NOT NULL,
	"content_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"data" "bytea" NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vehicle_photos_content_type" CHECK ("vehicle_photos"."content_type" in ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "vehicle_photos_size" CHECK ("vehicle_photos"."byte_size" between 1 and 3145728 and octet_length("vehicle_photos"."data") = "vehicle_photos"."byte_size"),
	CONSTRAINT "vehicle_photos_position_positive" CHECK ("vehicle_photos"."position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "vehicle_photos_vehicle_idx" ON "vehicle_photos" USING btree ("vehicle_id","position");