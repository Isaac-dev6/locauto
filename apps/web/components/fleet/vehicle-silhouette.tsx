"use client";

import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { CATEGORY_LABELS, type VehicleCategory } from "@/lib/vehicles";
import { paintFor, shadePaint } from "@/lib/vehicle-paint";

/**
 * Voiture de profil dessinée par Locauto pour chaque catégorie (aucune photo, aucune marque
 * reproduite), avant à droite. Elle prend la teinte déduite de la couleur saisie dans la fiche, avec
 * un léger modelé ; sans couleur reconnue, elle reste grise. Dès que l'agence ajoute une photo, la
 * photo principale prend sa place partout (ADR 0016) ; le dessin reste pour les véhicules sans photo.
 */
interface Shape {
  body: string;
  glass: string[];
  wheels: [number, number];
  r: number;
  /** Ligne de caisse (reflet). */
  line: string;
  head: [number, number];
  tail: [number, number];
}

const SHAPES: Record<VehicleCategory, Shape> = {
  city: {
    body: "M24 74 Q24 60 38 57 L62 53 Q78 31 106 29 L144 29 Q168 31 184 53 L204 57 Q216 60 216 72 L216 80 Q216 84 212 84 L28 84 Q24 84 24 80 Z",
    glass: ["M72 53 Q86 35 106 34 L122 34 L122 53 Z", "M128 34 L142 34 Q160 36 174 53 L128 53 Z"],
    wheels: [64, 178],
    r: 15,
    line: "M34 66 L208 66",
    head: [204, 62],
    tail: [25, 62],
  },
  compact: {
    body: "M16 74 Q16 61 30 58 L62 53 Q80 32 110 30 L146 30 Q170 32 188 53 L212 57 Q224 60 224 72 L224 80 Q224 84 220 84 L20 84 Q16 84 16 80 Z",
    glass: ["M72 53 Q88 36 110 35 L126 35 L126 53 Z", "M132 35 L144 35 Q162 37 177 53 L132 53 Z"],
    wheels: [60, 186],
    r: 15.5,
    line: "M26 66 L218 66",
    head: [212, 62],
    tail: [17, 62],
  },
  sedan: {
    body: "M10 74 Q10 62 26 59 L66 54 Q88 33 118 31 L146 31 Q172 32 194 52 L222 57 Q234 60 234 72 L234 80 Q234 84 230 84 L14 84 Q10 84 10 80 Z",
    glass: ["M78 54 Q96 38 118 37 L132 37 L132 54 Z", "M138 37 L146 37 Q166 38 182 54 L138 54 Z"],
    wheels: [58, 190],
    r: 16,
    line: "M20 66 L228 66",
    head: [222, 62],
    tail: [11, 62],
  },
  premium: {
    body: "M6 76 Q6 64 22 61 L64 56 Q90 35 124 33 L150 33 Q176 34 198 54 L226 59 Q238 62 238 73 L238 80 Q238 84 234 84 L10 84 Q6 84 6 80 Z",
    glass: ["M76 56 Q98 39 124 38 L136 38 L136 56 Z", "M142 38 L150 38 Q170 39 186 56 L142 56 Z"],
    wheels: [56, 192],
    r: 16.5,
    line: "M16 68 L232 68",
    head: [226, 64],
    tail: [7, 64],
  },
  suv: {
    body: "M10 72 Q10 56 24 54 L58 50 Q72 25 100 23 L168 23 Q188 24 200 46 L224 52 Q236 56 236 68 L236 80 Q236 84 232 84 L14 84 Q10 84 10 80 Z",
    glass: ["M66 50 Q79 29 100 29 L130 29 L130 50 Z", "M136 29 L166 29 Q182 30 192 50 L136 50 Z"],
    wheels: [60, 192],
    r: 18,
    line: "M20 64 L230 64",
    head: [224, 60],
    tail: [11, 60],
  },
  minivan: {
    body: "M10 74 L10 52 Q10 44 22 42 L44 38 Q62 20 90 19 L176 19 Q192 20 200 36 L220 50 Q236 55 236 68 L236 80 Q236 84 232 84 L14 84 Q10 84 10 80 Z",
    glass: ["M52 39 Q68 25 90 24 L124 24 L124 40 Z", "M130 24 L174 24 Q186 25 192 40 L130 40 Z"],
    wheels: [58, 192],
    r: 16,
    line: "M20 62 L230 62",
    head: [224, 60],
    tail: [11, 60],
  },
  van: {
    body: "M10 80 L10 38 Q10 20 30 20 L160 20 Q176 20 186 34 L206 54 L226 58 Q236 61 236 72 L236 80 Q236 84 232 84 L14 84 Q10 84 10 80 Z",
    glass: ["M150 27 L164 27 Q172 27 178 34 L194 54 L150 54 Z"],
    wheels: [56, 194],
    r: 16,
    line: "M20 62 L230 62",
    head: [224, 62],
    tail: [11, 62],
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
  const paint = paintFor(color);
  // Identifiant de dégradé propre à chaque dessin, sans caractères gênants dans url(#…).
  const id = `peinture${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox="0 0 246 106"
      className={cn("h-auto", className ?? "w-full")}
      role="img"
      aria-label={`Silhouette ${CATEGORY_LABELS[category].toLowerCase()}`}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shadePaint(paint, 0.28)} />
          <stop offset="0.55" stopColor={paint} />
          <stop offset="1" stopColor={shadePaint(paint, -0.35)} />
        </linearGradient>
      </defs>
      <ellipse cx="123" cy="98" rx="112" ry="6" fill="#000" fillOpacity="0.16" />
      <path d={shape.body} fill={`url(#${id})`} />
      {shape.glass.map((d) => (
        <path key={d} d={d} fill="#2a3138" fillOpacity="0.88" />
      ))}
      <path
        d={shape.line}
        stroke={shadePaint(paint, 0.45)}
        strokeWidth="1.2"
        strokeOpacity="0.55"
      />
      <rect x={shape.head[0]} y={shape.head[1]} width="10" height="5" rx="2" fill="#fff6d6" />
      <rect x={shape.tail[0]} y={shape.tail[1]} width="8" height="5" rx="2" fill="#b3122e" />
      {shape.wheels.map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="84" r={shape.r} fill="#1d1a1b" />
          <circle cx={cx} cy="84" r={shape.r * 0.58} fill="#c9c6c7" />
          <circle cx={cx} cy="84" r={shape.r * 0.42} fill="#8f8a8c" />
          <circle cx={cx} cy="84" r={shape.r * 0.14} fill="#e9e6e7" />
        </g>
      ))}
    </svg>
  );
}

/**
 * « Scène » : fond gris chaud avec un sol plus soutenu, sur lequel la voiture est posée. Une photo
 * détourée de l'agence prendra exactement la même place.
 */
export function VehicleStage({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn("relative rounded-[12px]", className)}
      style={{
        backgroundImage:
          "radial-gradient(120% 90% at 50% 100%, var(--stage-floor) 0%, var(--stage) 60%)",
      }}
    >
      {children}
    </div>
  );
}

/** Adresse d'une photo de véhicule, servie par l'API (session de l'agence obligatoire). */
export function vehiclePhotoUrl(vehicleId: string, photoId: string) {
  return `/api/fleet/vehicles/${vehicleId}/photos/${photoId}`;
}

/**
 * Photo d'un véhicule ; si elle ne se charge pas (supprimée entre-temps, réseau), on affiche
 * `fallback` à la place, sans image cassée.
 */
export function VehiclePicture({
  vehicleId,
  photoId,
  alt = "",
  className,
  fallback,
  eager = false,
}: {
  vehicleId: string;
  photoId: string;
  alt?: string;
  className?: string;
  fallback: ReactNode;
  eager?: boolean;
}) {
  const [failedId, setFailedId] = useState<string | null>(null);
  if (failedId === photoId) return <>{fallback}</>;
  return (
    <img
      src={vehiclePhotoUrl(vehicleId, photoId)}
      alt={alt}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className={className}
      onError={() => setFailedId(photoId)}
    />
  );
}

/**
 * Vignette d'un véhicule (listes, planning, accueil) : sa photo principale, ou à défaut sa
 * silhouette posée sur la scène.
 */
export function VehicleThumb({
  category,
  color,
  vehicleId,
  photoId,
  className,
}: {
  category: VehicleCategory;
  color: string | null;
  vehicleId?: string;
  photoId?: string | null;
  className?: string;
}) {
  const drawing = (
    <VehicleStage className={cn("px-1.5 pt-1.5 pb-0.5", className)}>
      <VehicleSilhouette category={category} color={color} />
    </VehicleStage>
  );
  if (!vehicleId || !photoId) return drawing;
  return (
    <VehiclePicture
      vehicleId={vehicleId}
      photoId={photoId}
      fallback={drawing}
      className={cn("aspect-[21/10] rounded-[12px] bg-stage object-cover", className)}
    />
  );
}
