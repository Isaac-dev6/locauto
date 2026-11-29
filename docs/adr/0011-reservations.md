# ADR 0011 — Réservations manuelles et disponibilités

Date : 29 novembre 2026 · Statut : accepté

## Contexte

L'agence saisit les locations prises au comptoir, par téléphone ou par e-mail. Il faut garantir qu'un véhicule ne soit jamais loué deux fois sur la même période. Il faut aussi appliquer les règles métier décidées par Isaac :

- la réservation porte sur un véhicule précis ;
- chaque agence choisit ses modes de remise ;
- la livraison peut être facturée ;
- chaque réservation a un code unique.

## Décision

- **L'occupation passe par `availability_blocks`.** Chaque réservation crée un blocage lié (`booking_id`). La contrainte d'exclusion PostgreSQL (ADR 0004) refuse deux occupations actives qui se chevauchent, même pour deux requêtes simultanées. Une contrainte impose qu'un blocage de type « réservation » ait une réservation, et seulement lui. Modifier les dates ou le véhicule met à jour le blocage dans la même transaction. Annuler désactive le blocage, ce qui libère le créneau.
- **Entretiens et immobilisations** : ce sont des blocages sans réservation (`maintenance`, `unavailable`), posés depuis la fiche véhicule (`fleet.manage`). Ils empêchent les réservations de la même façon. Les lever les désactive : on garde l'historique.
- **Code de réservation** : 8 caractères `XXXX-XXXX`, tirés au hasard (CSPRNG) dans un alphabet sans caractères ambigus (pas de 0/O, 1/I/L, 2/Z, 5/S, 8/B), soit environ 1,5 × 10¹¹ combinaisons. Le code est unique sur toute la plateforme, en vue de la marketplace. En cas de collision, on retire un code jusqu'à 5 fois.
- **Modes de remise** : `agency` (retrait en agence), `delivery` (livraison à domicile), `self_service` (remise autonome avec le code). L'agence choisit ses modes dans `booking_settings` (une ligne par agence, RLS ; par défaut, retrait en agence uniquement). Une réservation existante garde son mode même si l'agence cesse de le proposer.
- **Montants** : prix de la location saisi par l'agence et frais de livraison, en centimes entiers TTC. Les frais par défaut viennent des réglages et restent modifiables à chaque réservation. Hors livraison, les frais sont forcés à 0 (contrainte SQL). Le total n'est pas stocké : il est calculé. **Aucun paiement n'est simulé** : l'écran l'indique.
- **Intégrité entre tables** : clés étrangères composites `(vehicle_id, organization_id)` et `(customer_id, organization_id)`. Une réservation ne peut viser qu'un véhicule et un client de sa propre agence (testé en base et via l'API).
- **Effacement d'un client** : sans réservation, la fiche est supprimée. Avec des réservations, elle est **anonymisée** (nom « Client anonymisé », coordonnées et permis effacés, archivée). Ses réservations restent pour l'historique comptable, mais leurs notes, motifs d'annulation et adresses de livraison sont effacés, car ils peuvent identifier la personne.
- **Retrait d'un véhicule** refusé tant qu'il a des réservations à venir.
- **Fuseau horaire** : les instants sont stockés en UTC (`timestamptz`). L'écran saisit et affiche les heures dans le fuseau de l'agence (`organizations.timezone`, Europe/Paris par défaut), quel que soit le réglage de l'ordinateur.
- **Droits** :
  - `bookings.manage` pour créer, modifier et annuler (propriétaire, gestionnaire, agent) ;
  - `bookings.read` pour consulter (y compris le comptable) ;
  - `pricing.manage` pour les réglages (propriétaire, gestionnaire).

## Planning (ajout du 29 novembre 2026)

- `GET /bookings/planning?from&to` renvoie les véhicules en service et leurs occupations actives qui touchent la période. La période couvre au plus 62 jours.
- L'écran affiche deux semaines, du lundi au dimanche, dans le fuseau de l'agence. Les occupations sont placées à l'heure près.
- Un clic sur un jour libre ouvre une réservation préremplie avec ce véhicule et ce jour (9 h → lendemain 9 h). Le formulaire revérifie la disponibilité : le planning n'est qu'un raccourci, c'est toujours la contrainte d'exclusion qui tranche.

## Tableau de bord (ajout du 29 novembre 2026)

L'accueil de l'espace pro affiche uniquement des chiffres calculés à partir des données réelles :

- **Journée** (`GET /dashboard/today`, `bookings.read`) :
  - départs et retours du jour, dans le fuseau de l'agence ;
  - nombre de véhicules en location à l'instant présent, rapporté à la flotte en service.
- **Mois** (`GET /dashboard/stats`, `stats.read` : propriétaire, gestionnaire, comptable) :
  - **montant réservé** : total des réservations confirmées dont le départ tombe dans le mois. C'est un montant convenu, **pas un encaissement**, et l'écran l'indique ;
  - **taux d'occupation** : heures réservées des véhicules en service, rapportées aux heures de la flotte sur le mois. Les entretiens et indisponibilités ne comptent pas comme occupation ;
  - les annulations sont exclues partout.

## Hors périmètre (étapes suivantes)

- Chiffre d'affaires encaissé (avec les paiements), comparaison avec le mois précédent, graphiques.
- Glisser-déposer dans le planning pour déplacer une réservation.
- Grille tarifaire et calcul automatique du prix : le prix est saisi à la main pour l'instant.
- Temps tampon entre deux locations (nettoyage) : un retour et un départ à la même heure sont acceptés.
- Caution, acompte, paiement en ligne (Stripe) et contrats : phases suivantes.
- Ouverture d'une boîte à clés connectée : la remise autonome fournit le code, la boîte reste gérée par l'agence.
- Réservations par les clients eux-mêmes (marketplace, application mobile).
