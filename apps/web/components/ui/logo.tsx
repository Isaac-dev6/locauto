import { cn } from "@/lib/cn";

/** Marque provisoire « Locauto » : un repère géométrique simple et le nom en minuscules. */
export function Logo({
  className,
  inverted = false,
  onDeep = false,
}: {
  className?: string;
  inverted?: boolean;
  /** Sur le bordeaux très sombre de la barre latérale : repère bordeaux, nom en clair. */
  onDeep?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
        <rect width="24" height="24" rx="6" className={inverted ? "fill-on-panel" : "fill-brand"} />
        <path
          d="M7 6.5v11h10"
          fill="none"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={inverted ? "stroke-panel" : "stroke-on-brand"}
        />
        <circle cx="16.5" cy="8" r="1.75" className={inverted ? "fill-panel" : "fill-on-brand"} />
      </svg>
      <span
        className={cn(
          "font-display text-[19px] font-extrabold tracking-[-0.04em]",
          inverted ? "text-on-panel" : onDeep ? "text-on-deep" : "text-ink",
        )}
      >
        locauto
      </span>
    </span>
  );
}
