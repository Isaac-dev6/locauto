# ADR 0015 — Bordeaux affirmé : barre sombre, titres à caractère, voitures sur scène, frise de la journée

- Statut : accepté
- Date : 2026-11-29
- Complète : ADR 0013 (identité Bordeaux), ADR 0014 (navigation latérale et silhouettes)

## Contexte

Après les premières PR de la refonte, Isaac a jugé le résultat trop sage. Une recherche sur les
produits de location (Turo, logiciels d'agence) et les logiciels SaaS soignés (Stripe, Linear,
Attio) a abouti à une proposition plus affirmée, qu'il a demandé d'appliquer directement.
Moodboard : `/mnt/project-files/design/moodboard-bordeaux.html`.

## Décision

1. **Bordeaux très sombre** (`--deep`, #241015) pour la barre latérale, la barre du haut sur
   téléphone, le bandeau de la journée et le panneau des écrans de connexion. Le contenu reste
   clair, sur un fond gris chaud (`--canvas` #f7f4f3) qui détache les cartes blanches.
   Un rose bordeaux clair (`--deep-accent`) sert d'accent sur le fond sombre, où le bordeaux de
   marque manquerait de contraste.
2. **Titres en Bricolage Grotesque** (auto-hébergée via `@fontsource-variable`, jeton
   `font-display`). Figtree reste la police du texte, Geist Mono celle des plaques.
3. **Voitures dessinées avec modelé**, posées sur une **scène** (fond gris chaud et sol en
   dégradé, jetons `--stage` / `--stage-floor`) : `VehicleSilhouette`, `VehicleStage`,
   `VehicleThumb`. Toujours de profil, avant à droite. La teinte vient de la couleur saisie.
   Les photos de l'agence prendront la même place sur la même scène.
4. **Accueil « Aujourd'hui »** : un bandeau sombre avec le nombre de mouvements, les indicateurs
   et une frise horaire où chaque départ et retour est posé à son heure avec sa voiture, et un
   trait « maintenant ». Puis la liste des mouvements et la colonne « À faire ».

## Règles

- La colonne « À faire » ne contient que ce qui se déduit des données réelles : livraisons et
  remises par boîte à clés du jour, immobilisations qui commencent aujourd'hui, départs du
  lendemain, premier véhicule à ajouter. Aucun état « parti » ou « rendu » n'est affiché tant que
  l'état des lieux n'existe pas.
- Les étiquettes de la frise se répartissent sur trois lignes sans se chevaucher (`dayTimeline`,
  testé) ; la frise est masquée sur téléphone, où la liste suffit.

## Conséquences

- Toutes les pages pro héritent de la barre sombre et des nouveaux titres sans changement de
  structure. Les écrans flotte, planning et réservation seront retravaillés dans les PR suivantes.
