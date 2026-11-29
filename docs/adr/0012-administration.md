# ADR 0012 — Administration de la plateforme (admin minimal)

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Avant d'accueillir les premières agences, l'équipe Locauto doit pouvoir voir qui est inscrit, suivre l'activité de chaque agence et couper l'accès d'une agence (impayé, fraude, demande de l'agence). Isaac a choisi le périmètre « vue d'ensemble + suspension » : l'équipe Locauto ne consulte pas les données des clients des agences.

## Décision

- **Qui est administrateur** : la table globale `platform_admins` (un compte = une ligne). On n'y entre qu'en ligne de commande, avec un accès direct à la base : `pnpm admin grant <email>`, `pnpm admin revoke <email>`, `pnpm admin list`. Le compte doit exister et avoir confirmé son adresse. Aucun écran ne permet de devenir administrateur : une faille dans le site ne peut pas créer d'administrateur.
- **Contrôle d'accès** : les routes `/admin/*` de l'API exigent une session valide et une ligne dans `platform_admins`, relue à chaque requête (`PlatformAdminGuard`) : un administrateur révoqué perd l'accès immédiatement. Le profil (`GET /auth/me`) indique `isPlatformAdmin` pour afficher le lien « Administration ».
- **Pas de contournement de la Row-Level Security** : l'administration ne lit que des tables globales (organisations, comptes, membres, invitations) et des **comptages** (véhicules, clients, réservations) calculés agence par agence avec `withTenant()`. Aucune route ne renvoie le contenu d'une fiche client ou d'une réservation ; un test vérifie qu'aucune donnée client ne sort de l'administration.
- **Suspension** : `organizations.suspended_at` et `suspension_reason`. Une organisation suspendue est refusée par le `TenantGuard` sur toutes les routes de l'espace pro (403 `ORGANIZATION_SUSPENDED`) ; ses membres voient un écran « Accès suspendu » et peuvent passer à une autre de leurs organisations. Rien n'est supprimé : la réactivation rend l'accès tel quel. Le motif reste interne (jamais renvoyé à l'agence).
- **Traçabilité** : chaque suspension et réactivation est inscrite au journal d'audit de l'organisation (auteur, motif), affiché dans l'historique de la fiche agence.

## Conséquences

- La liste calcule l'activité agence par agence (une transaction par agence) et s'arrête à 200 organisations : suffisant pour la phase pilote, à remplacer par des compteurs agrégés quand le nombre d'agences le justifiera.
- La suspension ne révoque pas les sessions : elle bloque chaque requête, ce qui a le même effet et se lève sans reconnexion.
- La suspension ne touche pas les réservations existantes : elles restent dans la base, mais l'agence ne peut plus les gérer tant qu'elle est suspendue.
- Avant d'ouvrir aux agences pilotes, la double authentification devra être obligatoire pour les administrateurs.
- Hors périmètre pour l'instant : consulter les données d'une agence pour l'aider (mode support), facturation des abonnements, statistiques globales de chiffre d'affaires.
