-- Crée le rôle applicatif et sa base.
-- Le rôle n'est pas superutilisateur et n'a pas BYPASSRLS :
-- les politiques de Row-Level Security s'appliquent donc à lui, comme en production.
CREATE ROLE locauto LOGIN PASSWORD 'locauto' NOSUPERUSER NOBYPASSRLS NOCREATEROLE;
CREATE DATABASE locauto OWNER locauto;
-- Base séparée pour les tests automatisés.
CREATE DATABASE locauto_test OWNER locauto;
