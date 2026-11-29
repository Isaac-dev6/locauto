import { formatRegistration } from "@/lib/vehicles";

/** Immatriculation affichée comme une petite plaque. */
export function Plate({ value }: { value: string }) {
  return (
    <span className="inline-flex h-6 items-center rounded-sm border border-line-strong bg-surface px-1.5 text-[13px] font-semibold tracking-wide whitespace-nowrap text-ink tabular-nums">
      {formatRegistration(value)}
    </span>
  );
}
