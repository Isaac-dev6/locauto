# ADR 0001 — Monorepo TypeScript : Next.js, NestJS, PostgreSQL

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Un fondateur seul, assisté par Claude Code. Le produit combine un SaaS de gestion (beaucoup d'écrans métier), une marketplace (SEO indispensable) et un back-office. Les données sont très relationnelles et l'argent comme les réservations exigent une cohérence forte.

## Décision

- Un seul dépôt (pnpm + Turborepo), un seul langage (TypeScript strict).
- `apps/web` : Next.js, rendu serveur pour la marketplace.
- `apps/api` : NestJS, monolithe modulaire. Chaque module possède ses tables et n'est appelé par les autres que via son service.
- `packages/db` : PostgreSQL 16 avec Drizzle ORM et migrations SQL versionnées.

## Conséquences

- Un seul déploiement à opérer ; un module pourra devenir un service séparé plus tard si la charge le justifie.
- Drizzle plutôt que Prisma : plus proche du SQL, ce qui simplifie les contraintes d'exclusion et la RLS écrites à la main.
- NestJS 12 est en ESM : imports avec extension `.js`, tests via Vitest + SWC.
