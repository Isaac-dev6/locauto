# ADR 0014 — Navigation latérale et silhouettes de véhicules

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Isaac a validé la proposition de nouvelle structure issue de la recherche UX (Turo, Getaround, HiyaCar, logiciels d'agence, bibliothèques d'interface dont BoardUI). L'espace pro va gagner des rubriques (contrats, états des lieux, paiements) : une barre horizontale ne tiendra plus. Isaac veut aussi voir des voitures à l'écran.

## Décision

- **Ordinateur** : barre latérale groupée par usage (Aujourd'hui · Activité · Parc · Relation · Agence), organisation active en tête, personne connectée en pied. **Téléphone** : barre du haut avec menu complet, et onglets du quotidien en bas (Aujourd'hui, Réservations, Planning, Flotte, Clients). Les rubriques restent filtrées par les droits du rôle.
- **Silhouettes Locauto** (`components/fleet/vehicle-silhouette.tsx`) : un dessin de profil par catégorie (citadine, compacte, berline, SUV, monospace, utilitaire, premium), coloré d'après la couleur saisie librement (`lib/vehicle-paint.ts`). Aucune photo ni marque reproduite ; couleur inconnue : gris neutre. Affichées dans la flotte, le planning et les départs et retours du jour.
- L'API renvoie désormais `category` et `color` avec le véhicule d'une réservation et dans le planning.
- **BoardUI** : seuls les composants gratuits (licence MIT) peuvent être repris. Les composants Pro interdisent la diffusion du code source, incompatible avec un dépôt public.

## Conséquences

- Les photos réelles de l'agence remplaceront les silhouettes quand le stockage de fichiers (en Europe) sera choisi.
- Le site web a maintenant des tests unitaires (Vitest, `apps/web/test`), lancés par `pnpm test`.
