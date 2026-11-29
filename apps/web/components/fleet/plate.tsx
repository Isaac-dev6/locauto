import { formatRegistration } from "@/lib/vehicles";

/** Immatriculation affichée comme une petite plaque. */
export function Plate({ value }: { value: string }) {
  return (
    <span className="inline-flex h-6 items-center rounded-sm bg-surface-muted px-2 font-mono text-[12.5px] font-semibold tracking-wider whitespace-nowrap text-ink tabular-nums">
      {formatRegistration(value)}
    </span>
  );
}
