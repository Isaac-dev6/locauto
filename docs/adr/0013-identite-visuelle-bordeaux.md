# ADR 0013 — Identité visuelle « Bordeaux »

Date : 29 novembre 2026 · Statut : accepté · Remplace la partie « couleur et typographie » de l'ADR 0007

## Contexte

Isaac apprécie la structure des écrans livrés en Phase 1, mais pas leur apparence (vert pétrole, Inter). Trois directions ont été dessinées sur les vrais écrans (accueil, planning, connexion, en clair et en sombre) : Graphite, Bleu nuit et Bordeaux. Isaac a choisi Bordeaux, jugée « plutôt bien et pas très commune ».

## Décision

- **Couleur de marque : bordeaux profond `#7C1D35`** (`#E0798F` en mode sombre, pour rester lisible sur fond foncé). Une seule couleur de marque, toujours via les jetons de `apps/web/app/globals.css`.
- **Neutres chauds** : fond blanc pur, gris légèrement rosés (`#F6F4F3`, `#EFEBE9`), encre `#1D1A19`.
- **Typographie : Figtree** (variable) pour l'interface, **Geist Mono** pour les immatriculations et les codes. Les deux sont auto-hébergées via `@fontsource-variable/*` : aucun appel à Google Fonts.
- **Formes** : rayons de 8 à 16 px, boutons et badges en pilule, cartes posées sur une ombre légère avec une bordure presque invisible. Le jour courant du planning est un disque bordeaux.
- **Panneau de connexion** clair (sable rosé) au lieu d'un aplat de couleur.

## Conséquences

- Aucun composant ne contient de couleur en dur : changer de teinte reste une modification des jetons.
- La structure des pages ne change pas dans cette étape. Une recherche UX séparée (inspirations, mise en avant des véhicules avec photos) pourra faire évoluer la mise en page dans des pull requests suivantes.
- L'appli mobile client (ADR 0008) reprendra cette identité.
