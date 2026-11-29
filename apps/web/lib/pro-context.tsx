"use client";

import { createContext, useContext } from "react";
import type { CurrentOrganization, Profile } from "./api";

export interface ProContextValue {
  profile: Profile;
  /** `null` tant que l'utilisateur n'appartient à aucune organisation. */
  current: CurrentOrganization | null;
  refresh: () => Promise<void>;
  can: (capability: string) => boolean;
}

export const ProContext = createContext<ProContextValue | null>(null);

export function usePro(): ProContextValue {
  const value = useContext(ProContext);
  if (!value) throw new Error("usePro() doit être utilisé dans l'espace pro.");
  return value;
}
