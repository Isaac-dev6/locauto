"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { VehicleForm } from "@/components/fleet/vehicle-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { api } from "@/lib/api";
import { usePro } from "@/lib/pro-context";
import type { Vehicle } from "@/lib/vehicles";

export default function NewVehiclePage() {
  const router = useRouter();
  const { can } = usePro();

  if (!can("fleet.manage")) {
    return <Alert tone="error">Votre rôle ne permet pas d'ajouter un véhicule.</Alert>;
  }

  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-3 text-sm">
        <TextLink href="/pro/flotte">← Flotte</TextLink>
      </p>
      <PageHeader
        title="Ajouter un véhicule"
        description="Les informations de la carte grise suffisent pour commencer."
      />
      <Card>
        <CardBody className="sm:p-8">
          <VehicleForm
            submitLabel="Ajouter le véhicule"
            onCancel={() => router.push("/pro/flotte")}
            onSubmit={async (payload) => {
              const created = await api<Vehicle>("/fleet/vehicles", { body: payload });
              router.push(`/pro/flotte/${created.id}`);
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
