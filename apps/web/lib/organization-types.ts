import type { Organization } from "./api";

export const ORGANIZATION_TYPES: Array<{
  value: Organization["type"];
  label: string;
  description: string;
}> = [
  {
    value: "agency",
    label: "Agence de location",
    description: "La location de véhicules est votre activité principale.",
  },
  {
    value: "company",
    label: "Garage ou concession",
    description: "Vous louez des véhicules en complément d'une autre activité.",
  },
  {
    value: "network",
    label: "Réseau ou franchise",
    description: "Vous coordonnez plusieurs agences sous une même enseigne.",
  },
];

export function organizationTypeLabel(type: Organization["type"]): string {
  return ORGANIZATION_TYPES.find((t) => t.value === type)?.label ?? type;
}
