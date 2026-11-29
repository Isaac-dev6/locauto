import type { Metadata } from "next";
import { Suspense } from "react";
import { AcceptInvitation } from "./accept-invitation";

export const metadata: Metadata = { title: "Invitation · Locauto" };

export default function InvitationPage() {
  return (
    <Suspense>
      <AcceptInvitation />
    </Suspense>
  );
}
