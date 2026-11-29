# Locauto

Plateforme française de location automobile : un logiciel de gestion (SaaS) pour les loueurs professionnels, puis une marketplace de réservation pour les clients. « Locauto » est un nom de code provisoire.

État actuel : Phase 1 en cours. Authentification, organisations, rôles et invitations, premiers écrans (inscription, connexion, création d’agence, équipe), modules Flotte, Clients, Réservations (avec disponibilités et modes de remise), Planning, tableau de bord et administration de la plateforme (suivi et suspension des agences). Phase 1 terminée : restent la double authentification et la purge RGPD avant les agences pilotes.

## Démarrer en local

Prérequis : Node.js 22, pnpm 10 (`corepack enable`), Docker.

```bash
docker compose up -d     # base PostgreSQL locale
cp .env.example .env
pnpm install
pnpm build
pnpm db:migrate          # crée les tables
pnpm admin grant <email> # plus tard, une fois inscrit : accès à /admin
pnpm test                # tests (base locauto_test)
```

Puis, dans deux terminaux : `pnpm --filter @locauto/api dev` (API sur http://localhost:4000/health) et `pnpm --filter @locauto/web dev` (site sur http://localhost:3000).

En local, aucun e-mail n’est envoyé : les liens (confirmation, invitation, mot de passe) s’affichent dans le terminal de l’API, précédés de « E-MAIL NON ENVOYÉ ».

Tests dans un vrai navigateur : `pnpm test:e2e` (après `pnpm build`, API et site arrêtés : les tests les démarrent eux-mêmes sur les ports 4000 et 3000).

## Organisation du dépôt

| Dossier       | Contenu                                                                                 |
| ------------- | --------------------------------------------------------------------------------------- |
| `apps/api`    | API NestJS : seule autorité sur les données, les prix, les disponibilités et les droits |
| `apps/web`    | Application Next.js : marketplace, espace professionnel, back-office                    |
| `packages/db` | Schéma de base de données, migrations, isolation des loueurs                            |
| `docs/`       | Dossier de conception et décisions d'architecture (ADR)                                 |

## Documentation

- [Dossier de conception (Phase 0)](docs/conception.md)
- [Décisions d'architecture](docs/adr/)
- [Design system et écrans](docs/adr/0007-design-system-et-ecrans.md)
