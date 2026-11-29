-- Isolation des photos de véhicules entre agences (voir docs/adr/0003 et 0016).
ALTER TABLE "vehicle_photos" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "vehicle_photos" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "vehicle_photos"
  USING ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
-- Une photo appartient forcément à un véhicule de la même agence ; elle disparaît avec lui.
ALTER TABLE "vehicle_photos"
  ADD CONSTRAINT "vehicle_photos_vehicle_same_org_fk"
  FOREIGN KEY ("vehicle_id", "organization_id") REFERENCES "vehicles" ("id", "organization_id") ON DELETE CASCADE;
