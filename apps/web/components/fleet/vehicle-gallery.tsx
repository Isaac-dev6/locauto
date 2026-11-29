"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { cn } from "@/lib/cn";
import { PHOTO_MAX_COUNT, PhotoError, preparePhoto } from "@/lib/photo-resize";
import type { Vehicle } from "@/lib/vehicles";
import { VehiclePicture, VehicleSilhouette, VehicleStage } from "./vehicle-silhouette";

interface Photo {
  id: string;
  contentType: string;
  byteSize: number;
  position: number;
  createdAt: string;
}

/**
 * Photos d'un véhicule sur sa fiche : grande photo, vignettes, et pour qui gère la flotte,
 * ajout (plusieurs à la fois, ou prise de vue sur téléphone), suppression et choix de la photo
 * principale. La photo principale remplace le dessin dans toute l'application.
 */
export function VehicleGallery({
  vehicle,
  canManage,
  onCoverChange,
}: {
  vehicle: Vehicle;
  canManage: boolean;
  onCoverChange: (coverPhotoId: string | null) => void;
}) {
  const [photos, setPhotos] = useState<Photo[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const inputId = useId();

  const apply = useCallback(
    (list: Photo[], focus?: string | null) => {
      setPhotos(list);
      setSelected((current) => {
        const wanted = focus === undefined ? current : focus;
        return wanted && list.some((p) => p.id === wanted) ? wanted : (list[0]?.id ?? null);
      });
      onCoverChange(list[0]?.id ?? null);
    },
    [onCoverChange],
  );

  useEffect(() => {
    let cancelled = false;
    api<Photo[]>(`/fleet/vehicles/${vehicle.id}/photos`)
      .then((list) => {
        if (cancelled) return;
        setPhotos(list);
        setSelected(list[0]?.id ?? null);
      })
      .catch((e) => !cancelled && setError(errorMessage(e)));
    return () => {
      cancelled = true;
    };
  }, [vehicle.id]);

  const count = photos?.length ?? 0;
  const room = PHOTO_MAX_COUNT - count;
  const shown = photos?.find((p) => p.id === selected) ?? null;
  const shownIsCover = shown !== null && photos?.[0]?.id === shown.id;

  async function upload(files: File[]) {
    setError(null);
    setConfirmDelete(false);
    if (files.length === 0) return;
    const accepted = files.slice(0, Math.max(0, room));
    const problems: string[] = [];
    if (files.length > accepted.length) {
      problems.push(
        `${PHOTO_MAX_COUNT} photos au maximum par véhicule : ${files.length - accepted.length} photo(s) non ajoutée(s).`,
      );
    }
    let last: string | null = null;
    setProgress({ done: 0, total: accepted.length });
    for (const [i, file] of accepted.entries()) {
      try {
        const blob = await preparePhoto(file);
        const created = await api<Photo>(`/fleet/vehicles/${vehicle.id}/photos`, { file: blob });
        last = created.id;
      } catch (e) {
        problems.push(
          e instanceof PhotoError ? e.message : `« ${file.name} » : ${errorMessage(e)}`,
        );
      }
      setProgress({ done: i + 1, total: accepted.length });
    }
    setProgress(null);
    try {
      const list = await api<Photo[]>(`/fleet/vehicles/${vehicle.id}/photos`);
      apply(list, last ?? undefined);
    } catch (e) {
      problems.push(errorMessage(e));
    }
    if (problems.length > 0) setError(problems.join(" "));
  }

  async function act(run: () => Promise<Photo[]>, focus?: string | null) {
    setBusy(true);
    setError(null);
    try {
      apply(await run(), focus);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  const uploading = progress !== null;

  return (
    <section aria-label="Photos du véhicule" className="flex min-w-0 flex-col gap-3">
      <VehicleStage className="relative flex aspect-[16/10] items-end justify-center overflow-hidden">
        {shown ? (
          <VehiclePicture
            key={shown.id}
            vehicleId={vehicle.id}
            photoId={shown.id}
            eager
            alt={`${vehicle.make} ${vehicle.model}, photo ${photos!.indexOf(shown) + 1} sur ${count}`}
            className="absolute inset-0 h-full w-full object-contain"
            fallback={<Drawing vehicle={vehicle} />}
          />
        ) : (
          <Drawing vehicle={vehicle} />
        )}
        {shownIsCover && count > 1 && (
          <span className="absolute top-3 left-3 rounded-full bg-deep/85 px-2.5 py-1 text-xs font-medium text-on-deep">
            Photo principale
          </span>
        )}
      </VehicleStage>

      {count > 0 || canManage ? (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6" aria-label="Vignettes">
          {photos?.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setSelected(p.id);
                  setConfirmDelete(false);
                }}
                aria-label={`Voir la photo ${i + 1}${i === 0 ? " (principale)" : ""}`}
                aria-pressed={p.id === selected}
                className={cn(
                  "block aspect-[4/3] w-full overflow-hidden rounded-[10px] bg-stage ring-offset-2 ring-offset-surface outline-none focus-visible:ring-2 focus-visible:ring-brand",
                  p.id === selected ? "ring-2 ring-brand" : "opacity-80 hover:opacity-100",
                )}
              >
                <VehiclePicture
                  vehicleId={vehicle.id}
                  photoId={p.id}
                  className="h-full w-full object-cover"
                  fallback={<span className="block h-full w-full bg-stage" />}
                />
              </button>
            </li>
          ))}
          {canManage && room > 0 && (
            <li>
              <label
                htmlFor={inputId}
                className={cn(
                  "flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[10px] border border-dashed border-line-strong text-xs font-medium text-ink-muted hover:border-brand hover:text-brand",
                  uploading && "pointer-events-none opacity-55",
                )}
              >
                <span aria-hidden className="text-lg leading-none">
                  +
                </span>
                Ajouter
              </label>
            </li>
          )}
        </ul>
      ) : null}

      {canManage && (
        <input
          id={inputId}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          multiple
          className="sr-only"
          aria-label="Ajouter des photos"
          disabled={uploading}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void upload(files);
          }}
        />
      )}

      {uploading && (
        <p role="status" className="text-sm text-ink-muted">
          Envoi des photos… {progress.done} sur {progress.total}
        </p>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      {canManage && shown && !uploading && (
        <div className="flex flex-wrap items-center gap-2">
          {!shownIsCover && (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                act(
                  () =>
                    api<Photo[]>(`/fleet/vehicles/${vehicle.id}/photos/${shown.id}/cover`, {
                      method: "POST",
                    }),
                  shown.id,
                )
              }
            >
              Choisir comme photo principale
            </Button>
          )}
          {confirmDelete ? (
            <>
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() =>
                  act(
                    () =>
                      api<Photo[]>(`/fleet/vehicles/${vehicle.id}/photos/${shown.id}`, {
                        method: "DELETE",
                      }),
                    null,
                  )
                }
              >
                Supprimer définitivement
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Annuler
              </Button>
            </>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>
              Supprimer cette photo
            </Button>
          )}
        </div>
      )}

      <p className="text-xs text-ink-subtle">
        {count === 0
          ? canManage
            ? "Dessin selon la catégorie et la couleur. Ajoutez une photo : elle le remplacera dans la flotte, l'accueil et le planning. Conseil : voiture entière, de profil ou de trois quarts avant."
            : "Dessin selon la catégorie et la couleur : aucune photo pour l'instant."
          : `${count} photo${count > 1 ? "s" : ""} sur ${PHOTO_MAX_COUNT} possibles. La photo principale apparaît dans la flotte, l'accueil et le planning.`}
      </p>
    </section>
  );
}

function Drawing({ vehicle }: { vehicle: Vehicle }) {
  return (
    <VehicleSilhouette
      category={vehicle.category}
      color={vehicle.color}
      className="mb-[4%] w-[86%] max-w-md"
    />
  );
}
