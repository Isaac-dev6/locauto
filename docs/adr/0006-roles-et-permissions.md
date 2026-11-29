# ADR 0006 — Rôles, capacités et organisation active

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Un même utilisateur peut appartenir à plusieurs organisations (un gérant de deux agences, un comptable externe). Chaque membre a un rôle, et les droits doivent pouvoir évoluer (rôles personnalisés pour les réseaux d'agences en Phase 4) sans réécrire les modules.

## Décision

- La session porte une **organisation active**, choisie à la connexion (la première rejointe) et modifiable (`POST /organizations/switch`), uniquement vers une organisation dont l'utilisateur est membre.
- Les modules ne testent jamais un rôle : ils exigent une **capacité** (`members.manage`, `bookings.manage`…) avec le décorateur `@TenantRoute("capacité")`. Le tableau rôle → capacités est dans `apps/api/src/organizations/permissions.ts`.
- Le rôle est **relu en base à chaque requête** : un membre retiré ou rétrogradé perd ses droits immédiatement, sans attendre l'expiration de sa session.
- Une organisation garde toujours au moins un propriétaire (vérifié sous verrou pour éviter deux retraits simultanés).
- Une invitation est un lien à usage unique valable 7 jours, lié à une adresse e-mail : seul un compte confirmé avec cette adresse peut l'accepter.
- Les changements de membres et d'invitations sont inscrits au journal d'audit de l'organisation.

| Rôle         | Capacités                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------- |
| Propriétaire | Toutes, dont membres, abonnement, paramètres de l'organisation                               |
| Gestionnaire | Flotte, tarifs, clients, réservations, finances en lecture, statistiques, membres en lecture |
| Agent        | Flotte en lecture, clients, réservations                                                     |
| Comptable    | Réservations en lecture, finances en lecture, statistiques                                   |

## Conséquences

- `memberships` et `invitations` restent des tables globales gérées par le module Organisations ; toutes leurs requêtes filtrent explicitement par organisation, et des tests vérifient l'accès croisé.
- Le type d'organisation « particulier » est refusé à la création tant que l'ouverture aux particuliers n'est pas décidée.
