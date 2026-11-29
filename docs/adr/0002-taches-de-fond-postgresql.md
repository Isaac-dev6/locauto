# ADR 0002 — Pas de Redis au départ : tâches de fond dans PostgreSQL

Date : 29 novembre 2026 · Statut : accepté (mise en œuvre avec le module Notifications)

## Contexte

Il faudra envoyer des e-mails, expirer les demandes en attente, traiter des webhooks. Une file Redis ajoute un service à héberger, sauvegarder et surveiller.

## Décision

Utiliser pg-boss, une file de tâches stockée dans PostgreSQL. Les événements métier passent par une table « outbox » écrite dans la même transaction que l'action, ce qui garantit qu'aucun e-mail ne part si l'action échoue.

## Conséquences

Une seule base à opérer. Si le volume de tâches devient important, on pourra passer à Redis + BullMQ sans changer les modules émetteurs.
