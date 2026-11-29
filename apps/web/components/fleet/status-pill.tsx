import { cn } from "@/lib/cn";
import { STATUS_LABELS, type VehicleStatus } from "@/lib/fleet-status";

const TONES: Record<VehicleStatus, string> = {
  available: "bg-success-soft text-success",
  rented: "bg-brand-soft text-brand",
  maintenance: "bg-warning-soft text-warning",
  unavailable: "bg-surface text-ink-muted",
};

/** Pastille d'état du jour d'un véhicule (disponible, en location, entretien, indisponible). */
export function StatusPill({ status, className }: { status: VehicleStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center rounded-full px-2.5 text-xs font-semibold",
        TONES[status],
        className,
      )}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
