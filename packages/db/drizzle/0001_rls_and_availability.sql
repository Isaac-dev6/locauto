-- Contraintes et politiques de sécurité que Drizzle ne sait pas générer.
-- Voir docs/adr/0003-isolation-multi-tenant.md et docs/adr/0004-anti-double-reservation.md.

-- 1. Anti double réservation ---------------------------------------------------
-- btree_gist permet de combiner l'égalité (vehicle_id) et le chevauchement (period) dans un index GiST.
CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint

-- Une plage doit être bornée et semi-ouverte : [départ, retour).
ALTER TABLE "availability_blocks"
  ADD CONSTRAINT "availability_blocks_period_valid"
  CHECK (
    NOT isempty(period)
    AND NOT lower_inf(period) AND NOT upper_inf(period)
    AND lower_inc(period) AND NOT upper_inc(period)
  );
--> statement-breakpoint

-- Deux blocages actifs d'un même véhicule ne peuvent jamais se chevaucher,
-- même si deux requêtes arrivent au même instant.
ALTER TABLE "availability_blocks"
  ADD CONSTRAINT "availability_blocks_no_overlap"
  EXCLUDE USING gist ("vehicle_id" WITH =, "period" WITH &&)
  WHERE ("active");
--> statement-breakpoint

-- Un blocage appartient forcément à la même organisation que son véhicule.
ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_id_org_unique" UNIQUE ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "availability_blocks"
  ADD CONSTRAINT "availability_blocks_vehicle_same_org_fk"
  FOREIGN KEY ("vehicle_id", "organization_id")
  REFERENCES "vehicles" ("id", "organization_id") ON DELETE CASCADE;
--> statement-breakpoint

-- 2. Isolation des loueurs (Row-Level Security) ---------------------------------
-- La variable de session app.organization_id est posée par withTenant() côté application.
-- Si elle est absente, nullif(...) renvoie NULL et aucune ligne n'est visible : on échoue fermé.
-- FORCE s'applique aussi au propriétaire des tables (le rôle applicatif).

ALTER TABLE "vehicles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "vehicles" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "vehicles"
  USING ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "availability_blocks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "availability_blocks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "availability_blocks"
  USING ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint

ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_logs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "audit_logs"
  USING ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid)
  WITH CHECK ("organization_id" = nullif(current_setting('app.organization_id', true), '')::uuid);
--> statement-breakpoint

-- 3. Journal d'audit en ajout seul ----------------------------------------------
CREATE FUNCTION "audit_logs_append_only"() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs est en ajout seul : % interdit', TG_OP;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "audit_logs_no_update_delete"
  BEFORE UPDATE OR DELETE ON "audit_logs"
  FOR EACH ROW EXECUTE FUNCTION "audit_logs_append_only"();
