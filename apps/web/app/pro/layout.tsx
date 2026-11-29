import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ProShell } from "@/components/layout/pro-shell";

export const metadata: Metadata = { title: "Espace pro · Locauto" };

export default function ProLayout({ children }: { children: ReactNode }) {
  return <ProShell>{children}</ProShell>;
}
