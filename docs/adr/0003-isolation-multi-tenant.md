# ADR 0003 — Isolation des loueurs par Row-Level Security

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Un loueur ne doit jamais voir les données d'un autre loueur. Un filtre `WHERE organization_id = …` oublié dans une seule requête suffirait à provoquer une fuite.

## Décision

Deux barrières indépendantes :

1. Côté application, tout accès aux données d'un loueur passe par `withTenant(db, organizationId, fn)`, qui ouvre une transaction et pose la variable de session `app.organization_id`.
2. Côté base, chaque table métier a la Row-Level Security **activée et forcée**, avec une politique qui compare `organization_id` à cette variable. Sans variable, aucune ligne n'est visible (on échoue fermé).

L'application se connecte avec un rôle qui n'est ni superutilisateur ni `BYPASSRLS`, en local (voir `infra/postgres/init.sql`) comme en production.

## Conséquences

- Des tests d'intégration (`packages/db/test/tenant-isolation.test.ts`) vérifient lecture, modification, suppression et création croisées.
- Les tables globales (`users`, `organizations`, `memberships`) ne sont pas encore sous RLS : leur accès sera encadré par le module Identité (prochaine pull request), qui décidera de leurs politiques.
- Le journal d'audit est protégé contre toute modification ou suppression par un déclencheur.
