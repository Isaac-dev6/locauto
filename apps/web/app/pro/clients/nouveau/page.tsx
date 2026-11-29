"use client";

import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { CustomerForm } from "@/components/customers/customer-form";
import { Alert } from "@/components/ui/alert";
import { Card, CardBody } from "@/components/ui/card";
import { TextLink } from "@/components/ui/text-link";
import { api } from "@/lib/api";
import type { Customer } from "@/lib/customers";
import { usePro } from "@/lib/pro-context";

export default function NewCustomerPage() {
  const router = useRouter();
  const { can } = usePro();
  if (!can("customers.manage")) {
    return <Alert tone="error">Votre rôle ne permet pas d'ajouter un client.</Alert>;
  }
  return (
    <div className="mx-auto max-w-3xl">
      <p className="mb-3 text-sm">
        <TextLink href="/pro/clients">← Clients</TextLink>
      </p>
      <PageHeader
        title="Ajouter un client"
        description="Seuls le prénom et le nom sont obligatoires. Le reste pourra être complété au moment du contrat."
      />
      <Card>
        <CardBody className="sm:p-8">
          <CustomerForm
            submitLabel="Ajouter le client"
            onCancel={() => router.push("/pro/clients")}
            onSubmit={async (payload) => {
              const created = await api<Customer>("/customers", { body: payload });
              router.push(`/pro/clients/${created.id}`);
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
