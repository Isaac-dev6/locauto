-- Isolation des clients entre agences (voir docs/adr/0003 et 0010).
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "customers"
  USING ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint
-- Permettra aux réservations de référencer (client, organisation) et d'interdire un client d'une autre agence.
ALTER TABLE "customers"
  ADD CONSTRAINT "customers_id_org_unique" UNIQUE ("id", "organization_id");
