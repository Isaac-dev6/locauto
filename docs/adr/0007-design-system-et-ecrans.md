# ADR 0007 — Design system et premiers écrans

Date : 29 novembre 2026 · Statut : accepté (couleur et typographie remplacées par l'ADR 0013)

## Contexte

Les premiers écrans (inscription, connexion, création d'agence, équipe) doivent pouvoir être testés par Isaac dans un navigateur, et poser une base visuelle que tous les modules suivants réutiliseront. Direction demandée : sobre et haut de gamme, sans gabarit générique, sans dégradés ni surcharge ; le bureau compte autant que le mobile pour les professionnels.

## Décision

- **Tailwind CSS 4, sans bibliothèque de composants.** Les composants (`apps/web/components/ui`) sont écrits dans le dépôt : boutons, champs, alertes, cartes, badges, logo. Pas de dépendance lourde à mettre à jour, et une identité qui ne ressemble pas à tous les tableaux de bord.
- **Jetons de design** dans `apps/web/app/globals.css` : les composants n'utilisent que des noms (`bg-surface`, `text-ink-muted`, `bg-brand`…), jamais de couleurs en dur. Le mode sombre redéfinit les mêmes jetons (`prefers-color-scheme`).
  - Une seule couleur de marque, un vert pétrole profond (`#0F5C4D`), associé à l'automobile et à la confiance sans reprendre le bleu de tous les SaaS.
  - Neutres légèrement chauds (fond `#F7F7F5`), ombres très discrètes, rayons de 6 à 12 px.
  - Typographie Inter (variable, auto-hébergée via `@fontsource-variable/inter` : aucun appel à Google Fonts, rien à déclarer côté RGPD).
- **Navigateur → `/api/*` → API.** Next.js relaie les appels vers l'API : le cookie de session reste sur le même domaine (httpOnly, SameSite=Lax), sans CORS en production. L'adresse de l'API (`API_URL`) est figée au build.
- **Pages pro rendues côté navigateur** pour l'instant : la session est lue via `/auth/me`, les redirections (connexion, création d'agence) sont faites par `ProShell`. L'API reste la seule autorité : masquer un bouton n'est qu'un confort, chaque action est revérifiée côté serveur.
- **Honnêteté de l'interface** : les modules pas encore construits apparaissent comme « Bientôt », sans faux chiffres ni boutons inactifs déguisés.
- **Confirmation d'e-mail par un clic** sur la page ouverte par le lien, pas à l'ouverture : certains antispams ouvrent les liens automatiquement et consommeraient le jeton à usage unique.
- **Tests de bout en bout Playwright** (`apps/web/e2e`) sur la vraie API, le vrai site et un vrai PostgreSQL. En mode `console`, l'API peut écrire les e-mails dans un fichier (`MAIL_OUTBOX_FILE`) que les tests lisent pour suivre les liens. Un job CI dédié les exécute à chaque PR.

## Conséquences

- Le nom « locauto », le logo et la couleur sont provisoires : les changer revient à modifier `components/ui/logo.tsx` et quelques jetons.
- Le rendu côté navigateur des pages pro affiche un court indicateur de chargement. Quand les écrans métier arriveront (planning, réservations), on passera aux composants serveur là où cela accélère l'affichage.
- Derrière le relais Next.js, l'API voit l'adresse IP du serveur web : la limite de tentatives par IP devra lire `X-Forwarded-For` (à régler au moment du choix de l'hébergeur).
