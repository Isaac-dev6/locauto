# Locauto — règles de travail pour Claude

Isaac est le fondateur et la seule personne côté produit ; Claude fait office d'équipe de développement.
Isaac ne relit pas le code ligne à ligne : la qualité repose sur les tests, la CI et des pull requests faciles à tester.

## Règles non négociables

- Une pull request par fonctionnalité, description en français : ce qui change, comment le tester, compromis.
- Aucune fonctionnalité fictive présentée comme fonctionnelle. Aucun paiement, signature ou réservation simulé.
- Données de démonstration : uniquement via un script de seed de développement, jamais en production.
- Toute table métier porte `organization_id`, a la Row-Level Security activée et forcée, et un test prouve qu'une autre organisation n'y accède pas.
- Tout accès aux données d'un loueur passe par `withTenant()` (`packages/db`).
- Montants en centimes (entiers). Dates en `timestamptz`, plages `[début, fin)`.
- Les disponibilités passent par `availability_blocks` : ne jamais contourner la contrainte d'exclusion.
- Chaque décision structurante = un ADR dans `docs/adr/`.

## Commandes

- `docker compose up -d` : base PostgreSQL locale (rôle `locauto`, non superutilisateur).
- `pnpm install`, `pnpm build`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm format`.
- `pnpm db:generate` après une modification de `packages/db/src/schema.ts`, puis `pnpm db:migrate`.
- Contraintes SQL non générables (RLS, exclusion) : `pnpm --filter @locauto/db exec drizzle-kit generate --custom --name=<nom>`.

## Structure

- `apps/api` : NestJS (ESM). Un dossier par module métier dans `src/`.
- `apps/web` : Next.js (App Router) : marketplace, espace pro, admin.
- `packages/db` : schéma Drizzle, migrations SQL, `withTenant`, tests d'intégration sur vrai PostgreSQL.
- `docs/` : dossier de conception et ADR.
