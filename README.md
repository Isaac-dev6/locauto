# Locauto

Plateforme française de location automobile : un logiciel de gestion (SaaS) pour les loueurs professionnels, puis une marketplace de réservation pour les clients. « Locauto » est un nom de code provisoire.

État actuel : Phase 1 en cours. Socle technique et authentification côté API (inscription, vérification d’e-mail, connexion, mot de passe oublié, sessions). Pas encore d’écrans : l’interface arrive avec le design system.

## Démarrer en local

Prérequis : Node.js 22, pnpm 10 (`corepack enable`), Docker.

```bash
docker compose up -d     # base PostgreSQL locale
cp .env.example .env
pnpm install
pnpm build
pnpm db:migrate          # crée les tables
pnpm test                # tests (base locauto_test)
```

Puis, dans deux terminaux : `pnpm --filter @locauto/api dev` (API sur http://localhost:4000/health) et `pnpm --filter @locauto/web dev` (site sur http://localhost:3000).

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
