# ADR 0010 — Module Clients et données personnelles

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Une agence enregistre l'identité, les coordonnées et le permis de ses clients pour préparer les contrats. Ce sont des données personnelles au sens du RGPD : l'agence en est responsable de traitement, Locauto en est sous-traitant.

## Décision

- **Une fiche client par agence.** Un même conducteur qui loue chez deux agences a deux fiches distinctes, invisibles l'une de l'autre (Row-Level Security, testée en base et via l'API). Pas de base de clients partagée entre loueurs.
- **Minimisation** : seuls le prénom et le nom sont obligatoires. Le reste (e-mail, téléphone, date de naissance, adresse, permis) se complète quand c'est utile. Pas de pièce d'identité ni de photo de permis à ce stade.
- **Dates calendaires en `date`** (naissance, obtention du permis) : ce sont des jours, pas des instants. La règle « dates en `timestamptz` » de CLAUDE.md vise les instants (début et fin de location, horodatages).
- **Normalisation** : e-mail en minuscules, téléphone sans espaces ni ponctuation, codes pays ISO à deux lettres.
- **Journal d'audit sans données personnelles** : on y garde l'action, l'auteur, la date et la liste des champs modifiés, jamais leurs valeurs. Ainsi un effacement efface vraiment.
- **Archiver ou effacer** :
  - archiver masque le client sans rien perdre ;
  - effacer supprime définitivement la fiche (droit à l'effacement). Tant qu'aucune réservation n'existe, rien d'autre ne référence un client. Le module Réservations remplacera l'effacement par une **anonymisation** pour les clients ayant un historique comptable à conserver (10 ans pour les pièces comptables).
- **Recherche** sur le nom, le prénom, « prénom nom », l'entreprise, l'e-mail et le téléphone ; 200 résultats au maximum.
- **Droits** : `customers.read` et `customers.manage` pour le propriétaire, le gestionnaire et l'agent (le comptoir crée les clients). Le comptable n'y a pas accès.
- Contrainte `UNIQUE (id, organization_id)` posée dès maintenant pour que les réservations ne puissent référencer qu'un client de la même agence.

## Hors périmètre

- Détection des doublons (même e-mail ou téléphone) : à ajouter si le besoin apparaît au comptoir.
- Photo du permis et pièce d'identité : avec les contrats, chiffrées et à durée de conservation limitée.
- Durée de conservation automatique (purge des clients inactifs depuis 3 ans) : à mettre en place avant l'ouverture aux agences pilotes, avec les mentions d'information RGPD.
