# ADR 0004 — Anti double réservation par contrainte d'exclusion

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Deux clients ou deux agents peuvent réserver le même véhicule au même moment. Une vérification « est-ce libre ? » suivie d'une insertion laisse une fenêtre où les deux passent.

## Décision

Toute occupation d'un véhicule (réservation, maintenance, indisponibilité) est une ligne de `availability_blocks` avec une plage `tstzrange` semi-ouverte `[départ, retour)`. Une contrainte d'exclusion PostgreSQL interdit que deux blocages **actifs** d'un même véhicule se chevauchent :

```sql
EXCLUDE USING gist (vehicle_id WITH =, period WITH &&) WHERE (active)
```

Créer une réservation = insérer la réservation et son blocage dans la même transaction. En cas de chevauchement, PostgreSQL renvoie l'erreur `23P01`, détectée par `isExclusionViolation()` et traduite en « véhicule plus disponible ».

## Conséquences

- La garantie tient quel que soit le nombre de serveurs. Un test lance 20 insertions simultanées sur le même créneau : une seule réussit.
- Un retour à 10 h et un départ à 10 h le même jour ne se chevauchent pas (plages semi-ouvertes).
- Le calendrier professionnel et la marketplace liront la même table : la synchronisation est structurelle.
