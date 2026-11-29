# ADR 0008 — Une application mobile pour les clients, le web pour les professionnels

Date : 29 novembre 2026 · Statut : accepté (choix délégué par Isaac)

## Contexte

La vision d'Isaac : une **application mobile** où les particuliers s'inscrivent pour louer la voiture de leur choix, et où les professionnels inscrivent leur agence. Les premiers écrans livrés (PR #4) sont une application web responsive, ce qui a soulevé la question. Isaac a demandé quelle solution était la meilleure et nous a laissé trancher.

Les deux publics n'ont pas les mêmes usages :

- **Les loueurs** travaillent au comptoir et au bureau, sur ordinateur ou tablette : planning de la flotte, contrats, états des lieux, facturation. Ce sont de grands écrans, avec beaucoup de saisie, et plusieurs employés sur des postes partagés.
- **Les clients** cherchent, réservent et récupèrent une voiture depuis leur téléphone. Ils ont besoin de notifications, de la géolocalisation, de photos du permis et de l'état du véhicule, et d'une présence sur les stores.

## Décision

- **Espace pro : application web** (Next.js, `apps/web`), responsive pour rester utilisable sur tablette et téléphone. C'est le MVP de la Phase 1 et il ne change pas. Le back-office d'administration reste lui aussi sur le web.
- **Clients (marketplace, Phase 3) : application mobile iOS et Android** en **React Native avec Expo**, dans `apps/mobile` du même monorepo, branchée sur **la même API**.
  - Un seul langage (TypeScript) et les mêmes types et schémas de validation partagés que le reste du code.
  - Une seule base de code pour iOS et Android. Les builds et la publication sur les stores passent par EAS, sans Mac obligatoire.
  - Mises à jour rapides et accès aux fonctions du téléphone (caméra, localisation, notifications).
- Rien de métier ne vit dans l'application : prix, disponibilités, réservations et droits restent calculés par l'API, comme pour le web.

## Ce que l'API doit prévoir pour le mobile

- **Session par jeton pour le mobile.** Le web garde le cookie httpOnly. L'application recevra un jeton de session stocké dans le trousseau sécurisé du téléphone (`expo-secure-store`) et l'enverra dans l'en-tête `Authorization: Bearer`. On utilisera la même table `sessions`, haché de la même façon, révocable de la même façon. Le contrôle d'origine (anti-CSRF) ne concerne que les cookies : il ne s'applique pas aux requêtes porteuses d'un jeton.
- **Comptes clients distincts des comptes pro.** Un particulier qui loue n'appartient à aucune organisation. Les écrans et règles « client » seront ajoutés avec la marketplace, sans toucher à l'isolation des loueurs.
- **Liens des e-mails.** Confirmation et mot de passe oublié ouvriront l'application quand elle est installée (liens universels), sinon une page web.
- **Versionnement de l'API.** Une application installée ne se met pas à jour instantanément : les changements de l'API devront rester compatibles avec les versions encore en circulation.
- **Paiement.** Stripe sur mobile, avec le même principe qu'ailleurs : aucune donnée de carte ne passe par nos serveurs.

## Conséquences

- L'ordre des phases ne change pas : Phase 1 et 2 sur le web pour les professionnels, application mobile avec la marketplace en Phase 3.
- Il faudra des comptes développeur Apple (99 € par an) et Google (25 € une fois) au moment de publier.
- Question ouverte pour la Phase 3 : une vitrine web publique des agences (référencement Google) en plus de l'application. Elle est utile pour être trouvé, mais pas indispensable au lancement de l'application.
