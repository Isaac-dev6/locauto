import { cn } from "@/lib/cn";
import { CATEGORY_LABELS, type VehicleCategory } from "@/lib/vehicles";
import { paintFor } from "@/lib/vehicle-paint";

/**
 * Silhouette de profil dessinée par Locauto pour chaque catégorie de véhicule (aucune photo, aucune
 * marque reproduite). Elle prend la teinte déduite de la couleur saisie dans la fiche ; sans couleur
 * reconnue, elle reste grise. Les photos de l'agence la remplaceront quand elles existeront.
 */
const SHAPES: Record<
  VehicleCategory,
  { body: string; glass: string; wheels: Array<[number, number, number]> }
> = {
  city: {
    body: "M22 62 L22 47 Q24 41 34 39 L54 36 Q66 20 86 18 L122 18 Q140 19 152 34 L172 40 Q180 42 180 50 L180 62 Z",
    glass: "M62 36 Q72 24 88 22 L118 22 Q132 23 142 35 Z",
    wheels: [
      [56, 62, 11],
      [150, 62, 11],
    ],
  },
  compact: {
    body: "M12 62 L12 48 Q14 42 26 40 L58 36 Q74 21 96 19 L128 19 Q146 20 160 34 L182 40 Q190 42 190 50 L190 62 Z",
    glass: "M66 36 Q80 25 98 23 L126 23 Q140 24 150 35 Z",
    wheels: [
      [50, 62, 11.5],
      [156, 62, 11.5],
    ],
  },
  sedan: {
    body: "M8 62 L8 49 Q10 44 22 42 L54 38 Q72 23 94 21 L122 21 Q138 22 150 36 L184 40 Q192 42 192 50 L192 62 Z",
    glass: "M64 38 Q78 27 96 25 L120 25 Q134 26 142 37 Z",
    wheels: [
      [46, 62, 11.5],
      [160, 62, 11.5],
    ],
  },
  premium: {
    body: "M6 62 L6 50 Q8 45 22 43 L56 39 Q76 24 100 22 L126 22 Q144 23 156 37 L186 41 Q194 43 194 51 L194 62 Z",
    glass: "M66 39 Q82 28 102 26 L124 26 Q138 27 148 38 Z",
    wheels: [
      [46, 62, 12],
      [162, 62, 12],
    ],
  },
  suv: {
    body: "M10 62 L10 42 Q12 35 26 33 L50 31 Q60 15 80 13 L150 13 Q164 14 172 29 L184 33 Q192 35 192 45 L192 62 Z",
    glass: "M58 31 Q66 18 82 17 L146 17 Q158 18 165 31 Z",
    wheels: [
      [50, 62, 12.5],
      [154, 62, 12.5],
    ],
  },
  minivan: {
    body: "M10 62 L10 40 Q12 33 24 31 L42 28 Q54 12 76 11 L156 11 Q170 12 176 26 L186 32 Q192 35 192 44 L192 62 Z",
    glass: "M50 29 Q60 16 78 15 L152 15 Q164 16 170 29 Z",
    wheels: [
      [48, 62, 12],
      [156, 62, 12],
    ],
  },
  van: {
    body: "M8 62 L8 18 Q8 9 18 9 L142 9 Q158 9 168 24 L186 36 Q192 40 192 48 L192 62 Z",
    glass: "M146 14 L158 14 Q166 23 171 32 L146 32 Z",
    wheels: [
      [44, 62, 12],
      [158, 62, 12],
    ],
  },
};

export function VehicleSilhouette({
  category,
  color,
  className,
}: {
  category: VehicleCategory;
  color: string | null;
  className?: string;
}) {
  const shape = SHAPES[category] ?? SHAPES.compact;
  return (
    <svg
      viewBox="0 0 200 84"
      className={cn("h-auto", className ?? "w-full")}
      role="img"
      aria-label={`Silhouette ${CATEGORY_LABELS[category].toLowerCase()}`}
    >
      <ellipse cx="100" cy="74" rx="92" ry="5" fill="#000" fillOpacity="0.1" />
      <path d={shape.body} fill={paintFor(color)} stroke="rgb(0 0 0 / 0.18)" strokeWidth="1" />
      <path d={shape.glass} fill="#2b2f36" fillOpacity="0.82" />
      {shape.wheels.map(([cx, cy, r]) => (
        <g key={cx}>
          <circle cx={cx} cy={cy} r={r} fill="#1d1f23" />
          <circle cx={cx} cy={cy} r={r * 0.45} fill="#9aa0a8" />
        </g>
      ))}
    </svg>
  );
}
