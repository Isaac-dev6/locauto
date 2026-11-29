# 0017 — Nouvelle réservation par étapes et recherche rapide

- Statut : accepté
- Date : 2026-11-29

## Contexte

La création d'une réservation tenait sur un long formulaire, avec une liste déroulante pour
choisir le véhicule et un client à retrouver dans une autre liste. Pour une agence au comptoir
ou au téléphone, il faut aller vite sans se tromper de voiture ni de client.

## Décision

- La création passe par quatre étapes : dates, véhicule, client, remise et prix. Chaque étape est
  vérifiée avant la suivante, et une erreur renvoyée par l'API ramène à l'étape qui la contient.
- Un récapitulatif sombre reste visible à droite sur ordinateur (sous l'étape sur téléphone) :
  voiture, dates, durée, client, remise, total. Il porte le bouton principal sur ordinateur.
- Les véhicules libres s'affichent en cartes avec leur photo ou leur dessin. Un client peut être
  créé sans quitter la réservation (fiche minimale : prénom, nom, contacts). Pour une livraison,
  l'adresse de la fiche client est proposée.
- Rien n'est enregistré avant la dernière étape. Le véhicule reste protégé par la contrainte
  d'exclusion (ADR 0004) au moment de l'enregistrement.
- La modification d'une réservation garde le formulaire sur une page : tout y est déjà rempli.
- Recherche rapide (⌘K ou Ctrl+K, ou le bouton « Rechercher ») sur toutes les pages de l'espace
  pro : actions, pages, véhicules (filtrés sur place), clients et réservations (recherchés par
  l'API, `GET /bookings?q=` pour la référence, le nom du client ou l'immatriculation). Seul ce que
  le rôle permet de voir apparaît.

## Conséquences

- Plus de clics qu'un formulaire unique pour un habitué, compensés par la durée rapide, la
  présélection depuis le planning et le retour direct à une étape depuis le récapitulatif.
- La recherche de réservations est limitée aux 500 premières correspondances, comme la liste.
