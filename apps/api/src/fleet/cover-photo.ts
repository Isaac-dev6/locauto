import { getTableColumns, sql } from "drizzle-orm";
import { vehiclePhotos, vehicles } from "@locauto/db";

/**
 * Identifiant de la photo principale d'un véhicule (la première dans l'ordre choisi par l'agence),
 * ou `null` sans photo. Sous-requête soumise à la même Row-Level Security que la requête parente.
 * La colonne est écrite en toutes lettres : sur une requête à une seule table, Drizzle omet le nom de
 * la table et `id` désignerait alors la photo.
 */
export const coverPhotoId = () =>
  sql<string | null>`(
    select p.id from ${vehiclePhotos} p
    where p.vehicle_id = "vehicles"."id"
    order by p.position, p.created_at, p.id
    limit 1
  )`;

/** Toutes les colonnes d'un véhicule, plus sa photo principale. */
export const vehicleWithCover = () => ({
  ...getTableColumns(vehicles),
  coverPhotoId: coverPhotoId(),
});
