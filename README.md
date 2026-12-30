# Application web de messagerie instantanée

Projet L2 UNCHK G10 — cours *Framework Coté Server*. Application de messagerie en temps réel proposant une discussion générale, des messages privés et un espace d'administration.

**Technologies :** Node.js · Express.js · EJS · Socket.IO · MySQL · express-session · bcryptjs · Bootstrap 5

## Sommaire

[Fonctionnalités](#fonctionnalités) — ligne 21
[Prérequis](#prérequis) — ligne 33
[Installation](#installation) — ligne 41
[Base de données](#base-de-données) — ligne 57
[Lancement](#lancement) — ligne 75
[Scénario de démonstration](#scénario-de-démonstration) — ligne 84
[Tests](#tests) — ligne 92
[Structure du projet](#structure-du-projet) — ligne 104
[Événements Socket.IO](#événements-socketio) — ligne 125
[Utiliser le dépôt GitHub](#utiliser-le-dépôt-github) — ligne 134
[Dépannage](#dépannage) — ligne 155

## Fonctionnalités

- **Inscription libre** sur `/inscription`, avec connexion automatique et notification dans la discussion générale ; désactivable avec `INSCRIPTION_OUVERTE=false` dans `.env`
- Connexion sécurisée, rôles administrateur/utilisateur et changement obligatoire du mot de passe à la première connexion
- Administration des comptes : ajout, consultation, modification, désactivation/réactivation et photo
- Notification automatique lors de l'ajout d'un utilisateur
- Discussion générale en temps réel et historique paginé : 50 messages par chargement, avec récupération des anciens messages au défilement
- Messagerie privée confidentielle : historique, messages non lus, accusés de lecture et notifications
- Statut en ligne/hors ligne avec prise en charge du multi-onglets et date de dernière connexion
- Bonus : indicateur « en train d'écrire », modification/suppression de messages, emojis et partage de fichiers jusqu'à 10 Mo
- Sécurité : sessions en base, limitation des tentatives de connexion, en-têtes Helmet, protection XSS et contrôle d'accès aux fichiers/conversations

## Prérequis

Sous Windows :

1. **Node.js 18 ou plus** — [nodejs.org](https://nodejs.org) — vérification : `node -v`
2. **MySQL 8** ou MariaDB, en cours d'exécution — MySQL Installer ou XAMPP
3. VS Code (facultatif)

## Installation

Ouvrir un terminal dans le dossier du projet :

```bash
npm install
copy .env.example .env
```

Configurer ensuite le fichier `.env` :

- `DB_USER` / `DB_PASSWORD` : identifiants MySQL ; sous XAMPP : `root` avec un mot de passe vide
- `SESSION_SECRET` : chaîne aléatoire longue
- `ADMIN_IDENTIFIANT` / `ADMIN_MOT_DE_PASSE` : identifiants du compte administrateur
- `INSCRIPTION_OUVERTE` : `true` pour permettre les inscriptions publiques, `false` pour réserver la création des comptes à l'administrateur

## Base de données

Choisir une des deux méthodes pour créer la base :

```bash
npm run init-db                          # Exécution de database/schema.sql via Node
mysql -u root -p < database/schema.sql   # Utilisation du client MySQL
```

Puis créer le compte administrateur :

```bash
npm run seed         # Administrateur uniquement
npm run seed:demo    # Administrateur + 4 comptes de démonstration
```

Mot de passe des comptes de démonstration : `Demo@2026`

## Lancement

```bash
npm start            # Production
npm run dev          # Développement avec redémarrage automatique
```

Ouvrir http://localhost:3000. Lors de la première connexion, utiliser les identifiants administrateur définis dans `.env`, puis changer le mot de passe obligatoire.

## Scénario de démonstration

1. Se connecter en `admin`, changer le mot de passe, ouvrir **Administration** et ajouter un utilisateur.
2. Ouvrir un second navigateur ou une fenêtre privée, puis se connecter avec `mdiop` / `Demo@2026`.
3. Observer la notification d'arrivée dans la discussion générale, puis échanger des messages en temps réel.
4. Envoyer un message privé : vérifier le badge « non lu », puis les coches bleues après sa lecture.
5. Désactiver depuis l'espace administrateur un compte actuellement connecté : celui-ci est déconnecté immédiatement.

## Tests

Avec le serveur lancé et la base initialisée via `npm run seed:demo` :

```bash
npm run test:integration
```

Le jeu de tests comprend 44 vérifications portant notamment sur l'authentification, les rôles, le temps réel, la confidentialité, les fichiers, la désactivation des comptes et la limitation des tentatives.

> Le test modifie le mot de passe de l'administrateur vers `Nouveau@2026` et déclenche temporairement la limitation de connexion. Relancer ensuite le serveur.

## Structure du projet

Architecture MVC :

```text
database/        schema.sql, init-db.js, seed.js
src/
  app.js         Point d'entrée Express, session, Helmet et Socket.IO
  config/        Connexion MySQL
  middlewares/   Authentification, rôles et upload Multer
  models/        Requêtes SQL des utilisateurs et messages
  controllers/   Logique métier
  routes/        Déclaration des routes
  sockets/       Socket.IO et registre de présence
  views/         Pages EJS
  utils/         Validation et formatage
public/          CSS et JavaScript client
uploads/         Photos et fichiers joints
tests/           Tests d'intégration
```

## Événements Socket.IO

| Client → serveur | Serveur → clients |
|---|---|
| `general:envoyer` / `modifier` / `supprimer` / `saisie` | `general:nouveau` / `modifie` / `supprime` / `saisie` |
| `prive:envoyer` / `modifier` / `supprimer` / `lu` / `saisie` | `prive:nouveau` / `modifie` / `supprime` / `lu` / `lu-moi` / `saisie` |
| Connexion / déconnexion | `presence:maj`, `utilisateurs:maj`, `compte:desactive` |

## Utiliser le dépôt GitHub

```bash
# Cloner le dépôt
git clone https://github.com/SD-NetworkHacker/Projet-L2-Messagerie.git
cd Projet-L2-Messagerie

# Installer les dépendances
npm install

# Récupérer les dernières modifications
git pull origin main

# Envoyer les modifications
git add .
git commit -m "Description des modifications"
git push origin main
```

Si le dépôt est déjà cloné, se placer dans son dossier puis exécuter `git pull origin main` pour récupérer les dernières modifications.

## Dépannage

- **`ECONNREFUSED`** : MySQL n'est pas démarré ou `DB_HOST` / `DB_PORT` sont incorrects.
- **`Access denied for user`** : vérifier `DB_USER` et `DB_PASSWORD` dans `.env`.
- **« Trop de tentatives »** : attendre 15 minutes ou relancer le serveur pour réinitialiser le compteur en mémoire.
- **Port 3000 occupé** : changer `PORT` dans `.env`.
