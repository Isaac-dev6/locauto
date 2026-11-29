# 0016 — Photos des véhicules stockées dans PostgreSQL

- Statut : accepté
- Date : 2026-11-29

## Contexte

Les agences veulent voir leurs vraies voitures dans la flotte, l'accueil et le planning, à la place
des silhouettes dessinées (ADR 0015). Il faut stocker des fichiers images, isolés par agence comme
toutes les autres données.

## Décision

- Table `vehicle_photos` (`organization_id`, Row-Level Security activée et forcée, clé étrangère
  composite vers le véhicule de la même agence, suppression en cascade avec le véhicule).
- Le contenu est stocké dans la base (`bytea`), 3 Mo au plus par photo, 12 photos au plus par
  véhicule. Formats JPEG, PNG, WebP, reconnus d'après les premiers octets du fichier et non
  d'après l'extension ou l'en-tête envoyé.
- Le navigateur réduit chaque photo à 1 600 px sur le grand côté et la compresse en WebP (ou JPEG)
  avant l'envoi : une photo de téléphone pèse alors quelques centaines de Ko.
- La photo de position 0 est la photo principale. L'API ajoute `coverPhotoId` aux véhicules (liste,
  fiche, planning, réservations) ; le site l'affiche et garde la silhouette quand il n'y en a pas
  ou si l'image ne se charge pas.
- Les photos sont servies par l'API derrière la session de l'agence (`fleet.read`), avec
  `Cache-Control: private, immutable` : une photo ne change jamais, une nouvelle photo a un nouvel
  identifiant.

## Conséquences

- Aucun service externe à ouvrir ni à payer pour démarrer ; sauvegardes et isolation identiques au
  reste des données.
- La base grossit avec les photos (environ 300 Ko × 12 × nombre de véhicules). Quand la marketplace
  publique arrivera (photos visibles sans session, en grand volume), on passera à un stockage
  objet (S3 ou équivalent) derrière un CDN ; la table gardera les métadonnées et la même API.
- Aucune photo de démonstration n'est livrée : les tests fabriquent des images étiquetées
  « Photo d'essai ».
