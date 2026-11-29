# Dossier de conception — Phase 0

Le dossier complet (architecture, schéma de données, modules, rôles, roadmap, risques, MVP) est rédigé et maintenu dans un document partagé :
https://claude.ai/artifact/2F1XgHaoNCyda6AcXyFvuX

## Résumé des décisions validées (29 novembre 2026)

- Lancement réservé aux **loueurs professionnels**. Les particuliers viendront après validation du marché et d'un partenariat assurantiel.
- MVP = Phase 1 : authentification, organisations et rôles, flotte, clients, réservations manuelles, calendrier, tableau de bord, admin minimal. Sans paiement en ligne ni marketplace.
- Monorepo TypeScript : Next.js (web), NestJS (API, monolithe modulaire), PostgreSQL (Drizzle).
- Espace pro et back-office sur le **web** ; marketplace clients en **application mobile** iOS/Android (React Native + Expo, Phase 3), branchée sur la même API ([ADR 0008](adr/0008-application-mobile-clients.md)).
- Isolation des loueurs par Row-Level Security PostgreSQL, anti double réservation par contrainte d'exclusion.
- Tâches de fond dans PostgreSQL (pg-boss) plutôt que Redis au départ ; hébergement géré en Union européenne.
- Paiements : Stripe Connect (Phase 2). Signature : Yousign (Phase 2).

## Ordre de la Phase 1

1. Socle technique (ce dépôt, première pull request).
2. Authentification et organisations.
3. Design system et premiers écrans (inscription, connexion, agence, équipe).
4. Flotte.
5. Clients (CRM).
6. Disponibilités et réservations manuelles (véhicule précis, code unique, trois modes de remise, frais de livraison : ADR 0011).
7. Calendrier.
8. Tableau de bord, puis admin minimal (suivi des agences et suspension, sans accès aux données de leurs clients : ADR 0012).
