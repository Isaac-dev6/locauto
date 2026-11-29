-- Réservations : isolation des agences et cohérence entre tables (voir docs/adr/0011-reservations.md).

-- 1. Une réservation ne peut viser qu'un véhicule et un client de sa propre agence.
--    Pas de ON DELETE CASCADE : un client ayant des réservations est anonymisé, jamais supprimé.
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_vehicle_same_org_fk"
  FOREIGN KEY ("vehicle_id", "organization_id") REFERENCES "vehicles" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_customer_same_org_fk"
  FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_id_org_unique" UNIQUE ("id", "organization_id");
--> statement-breakpoint

-- 2. Le blocage d'une réservation appartient à la même agence que la réservation.
ALTER TABLE "availability_blocks"
  ADD CONSTRAINT "availability_blocks_booking_same_org_fk"
  FOREIGN KEY ("booking_id", "organization_id") REFERENCES "bookings" ("id", "organization_id")
  ON DELETE CASCADE;
--> statement-breakpoint

-- 3. Row-Level Security.
ALTER TABLE "bookings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "bookings" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "bookings"
  USING ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
ALTER TABLE "booking_settings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "booking_settings" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "booking_settings"
  USING ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid);
