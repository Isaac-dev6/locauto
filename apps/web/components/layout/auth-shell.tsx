import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui/logo";

/**
 * Mise en page des écrans d'authentification : le formulaire à gauche, un panneau de marque sobre
 * à droite sur grand écran (masqué sur mobile pour aller droit au formulaire).
 */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <main className="flex flex-col px-6 py-8 sm:px-10">
        <Link href="/" className="w-fit rounded-sm" aria-label="Locauto, accueil">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-[400px]">
            <h1 className="text-2xl font-semibold tracking-[-0.02em] text-ink">{title}</h1>
            {description && <p className="mt-2 text-base text-ink-muted">{description}</p>}
            <div className="mt-8">{children}</div>
            {footer && <div className="mt-8 text-sm text-ink-muted">{footer}</div>}
          </div>
        </div>
        <p className="text-xs text-ink-subtle">© {new Date().getFullYear()} Locauto</p>
      </main>
      <aside className="relative hidden overflow-hidden bg-panel lg:block" aria-hidden="true">
        <BrandPanel />
      </aside>
    </div>
  );
}

function BrandPanel() {
  return (
    <div className="flex h-full flex-col justify-between p-12 text-on-panel">
      <Logo inverted />
      <div className="max-w-md">
        <p className="text-3xl font-semibold leading-tight tracking-[-0.025em]">
          Votre flotte, vos réservations et vos contrats, au même endroit.
        </p>
        <p className="mt-4 text-base text-on-panel/75">
          Le logiciel des loueurs de voitures, conçu pour le comptoir comme pour le bureau.
        </p>
      </div>
      <PlanningMotif />
    </div>
  );
}

/** Motif abstrait évoquant un planning de flotte (lignes = véhicules, barres = locations). */
function PlanningMotif() {
  const rows = [
    [0, 28, 40, 22],
    [12, 34, 58, 30],
    [4, 18, 30, 44],
    [22, 40, 70, 18],
  ];
  return (
    <svg viewBox="0 0 400 140" className="w-full max-w-md" fill="none">
      {rows.map((row, i) => {
        const y = 10 + i * 34;
        const [a = 0, w1 = 0, b = 0, w2 = 0] = row;
        return (
          <g key={i}>
            <line
              x1="0"
              x2="400"
              y1={y + 9}
              y2={y + 9}
              stroke="currentColor"
              strokeOpacity="0.12"
            />
            <rect
              x={a * 3}
              y={y}
              width={w1 * 3}
              height="18"
              rx="4"
              fill="currentColor"
              fillOpacity="0.9"
            />
            <rect
              x={(a + w1 + b / 4) * 3}
              y={y}
              width={w2 * 3}
              height="18"
              rx="4"
              fill="currentColor"
              fillOpacity="0.35"
            />
          </g>
        );
      })}
    </svg>
  );
}
