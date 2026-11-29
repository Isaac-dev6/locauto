# ADR 0005 — Authentification par session serveur

Date : 29 novembre 2026 · Statut : accepté

## Contexte

Les loueurs utiliseront l'espace pro toute la journée, souvent sur un poste partagé d'agence. Il faut pouvoir fermer une session à distance et couper tous les accès après un changement de mot de passe.

## Décision

- **Sessions côté serveur**, pas de JWT. Le navigateur reçoit un jeton aléatoire de 256 bits dans un cookie `httpOnly`, `SameSite=Lax`, `Secure` en production, valable 30 jours. La base ne stocke que son hachage SHA-256.
- **Mots de passe** hachés avec Argon2id (paramètres OWASP), 10 caractères minimum.
- **Vérification de l'e-mail obligatoire** avant la première connexion. Liens à usage unique : 24 h pour la vérification, 1 h pour la réinitialisation. Seul le hachage du jeton est stocké, et un nouveau lien invalide le précédent.
- **Pas d'énumération des comptes** : inscription, mot de passe oublié et connexion répondent de la même façon que l'adresse existe ou non.
- **Limitation des tentatives** en base (partagée entre serveurs) : 5 échecs par adresse ou 30 par IP sur 15 minutes.
- **CSRF** : cookie `SameSite=Lax` + refus des requêtes de modification dont l'en-tête `Origin` n'est pas le site Locauto.
- **E-mails** : Brevo en production. En développement et en test, le mode `console` n'envoie rien et l'écrit dans les journaux ; l'API refuse de démarrer en production dans ce mode.

## Conséquences

- La réinitialisation du mot de passe ferme toutes les sessions de l'utilisateur.
- Les tables `users`, `sessions`, `auth_tokens` et `login_attempts` sont globales (non rattachées à un loueur) : elles ne sont accessibles que par le module Identité.
- La double authentification (2FA) arrive dans une pull request suivante, avant l'ouverture aux agences pilotes.
