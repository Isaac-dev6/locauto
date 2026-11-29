# ADR 0009 — Module Flotte

Date : 29 novembre 2026 · Statut : accepté

## Contexte

La flotte est la base de tout le reste (disponibilités, réservations, contrats, états des lieux). Un véhicule doit pouvoir être retrouvé des années plus tard dans un contrat ou une facture, même après sa vente.

## Décision

- **Pas de suppression.** Un véhicule est « retiré de la flotte » (`retired_at`) et peut y être remis. Il garde sa fiche et, plus tard, son historique de locations. Les blocages de disponibilité et les réservations le référencent sans risque de disparition.
- **Immatriculation normalisée** à l'enregistrement (majuscules, sans espaces, points ni tirets : `AB123CD`), affichée au format SIV (`AB-123-CD`) quand elle s'y prête. Les anciens formats FNI (`123 ABC 75`) sont acceptés. L'unicité est vérifiée par agence : deux agences peuvent avoir la même plaque, une agence ne peut pas l'avoir en double. Une contrainte SQL vérifie le format.
- **Caractéristiques en listes fermées** (catégorie, énergie, boîte) : nécessaires aux filtres de recherche de la future marketplace et aux grilles de tarifs. Champs facultatifs : année, couleur, VIN (17 caractères), kilométrage, notes internes.
- **Droits** : `fleet.read` pour consulter (propriétaire, gestionnaire, agent), `fleet.manage` pour ajouter, modifier, retirer (propriétaire, gestionnaire). Le comptable ne voit pas la flotte.
- **Journal d'audit** : création, modification (avant/après), retrait et remise en service sont inscrits dans la même transaction que le changement.
- **Isolation** : toutes les requêtes passent par `withTenant()` ; la Row-Level Security existante sur `vehicles` s'applique.

## Hors périmètre (prochaines étapes)

- Photos et documents (carte grise, assurance, contrôle technique) : nécessitent le stockage de fichiers (S3 en UE), à ajouter avec les états des lieux.
- Indisponibilités (entretien, réparation) : via `availability_blocks`, avec le module Disponibilités.
- Tarifs : module Tarification séparé (`pricing.manage`).
- Import en masse (CSV) : utile pour une agence pilote avec beaucoup de véhicules ; à faire si le besoin se confirme.
