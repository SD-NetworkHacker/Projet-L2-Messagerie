# Application web de messagerie instantanée

Projet L2 UNCHK G10 — cours **Framework Coté Server**. Application de messagerie en temps réel avec discussion générale, messagerie privée et espace d'administration.

**Technologies :** Node.js, Express.js, EJS, Socket.IO, MySQL, express-session, bcryptjs et Bootstrap 5.

## Sommaire

- [Fonctionnalités](#fonctionnalités)
- [Prérequis](#prérequis)
- [Installation](#installation)
- [Base de données](#base-de-données)
- [Lancement](#lancement)
- [Scénario de démonstration](#scénario-de-démonstration)
- [Tests d'intégration](#tests-dintégration)
- [Structure du projet](#structure-du-projet)
- [Événements Socket.IO](#événements-socketio)
- [Versionnage Git](#versionnage-git)
- [Dépannage](#dépannage)

## Fonctionnalités

- Inscription publique configurable et connexion automatique après création du compte.
- Connexion sécurisée, rôles administrateur/utilisateur et changement obligatoire du mot de passe à la première connexion.
- Option « Se souvenir de moi » pour conserver la session jusqu'à 30 jours ; sans cette option, la session dure 8 heures.
- Gestion des comptes : ajout, consultation, modification, désactivation/réactivation et photo de profil.
- Discussion générale en temps réel avec historique paginé par blocs de 50 messages.
- Messagerie privée confidentielle avec historique, messages non lus, accusés de lecture et notifications.
- Présence en ligne/hors ligne compatible avec plusieurs onglets.
- Indicateur de saisie, modification/suppression, emojis et fichiers joints jusqu'à 10 Mo.
- Sessions stockées en base MySQL, en-têtes Helmet, limitation des tentatives de connexion et contrôle d'accès aux fichiers.

## Prérequis

- Node.js 18 ou plus.
- MySQL 8 ou MariaDB compatible.
- Une base de données accessible avec un utilisateur autorisé à créer la base `messagerie`.
- Git pour travailler avec le dépôt.

Vérifier les outils installés :

```bash
node -v
npm -v
git --version
```

## Installation

Depuis la racine du projet :

```bash
npm install
copy .env.example .env
```

Configurer ensuite `.env` :

- `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` et `DB_NAME`.
- `SESSION_SECRET` : valeur longue, aléatoire et privée.
- `ADMIN_*` : informations du compte administrateur.
- `INSCRIPTION_OUVERTE` : `true` pour autoriser les inscriptions publiques, sinon `false`.

Ne jamais versionner `.env`, les identifiants réels ou les données téléversées.

## Base de données

Initialiser le schéma :

```bash
npm run init-db
```

Créer ensuite le compte administrateur :

```bash
npm run seed
```

Pour créer aussi les quatre comptes de démonstration :

```bash
npm run seed:demo
```

Mot de passe des comptes de démonstration : `Demo@2026`.

Le script d'initialisation crée la base `messagerie` et les tables nécessaires. Une initialisation SQL directe reste possible avec MySQL/MariaDB :

```bash
mysql -u root -p < database/schema.sql
```

## Lancement

Trois commandes sont utiles pour travailler avec l'application :

- `npm start` lance l'application avec `nodemon`. Cette commande surveille les fichiers JavaScript et redémarre automatiquement le serveur lors d'une modification.
- `npm run dev` lance `node --watch src/app.js`. Elle utilise le mode surveillance intégré à Node.js et convient au développement.
- `npm run test:integration` lance la suite d'intégration ; elle suppose que le serveur est déjà lancé et que la base de test est prête.

Pour un lancement quotidien ou de démonstration :

```bash
npm start
```

Pour le développement avec le mode surveillance intégré de Node.js :

```bash
npm run dev
```

Application locale : http://localhost:3000.

Le port peut être modifié avec `PORT` dans `.env`. Lors de la première connexion administrateur, le mot de passe doit être changé.

## Scénario de démonstration

1. Se connecter en `admin`, changer le mot de passe, ouvrir **Administration** et ajouter un utilisateur.
2. Ouvrir un second navigateur ou une fenêtre privée, puis se connecter avec `mdiop` / `Demo@2026`.
3. Observer la notification d'arrivée dans la discussion générale, puis échanger des messages en temps réel.
4. Envoyer un message privé : vérifier le badge « non lu », puis les coches bleues après sa lecture.
5. Désactiver depuis l'espace administrateur un compte actuellement connecté : celui-ci est déconnecté immédiatement.

## Tests d'intégration

Avec le serveur lancé et une base de test initialisée :

```bash
npm run seed:demo
npm run test:integration
```

La suite contient 44 vérifications couvrant l'authentification, les rôles, le temps réel, la confidentialité, les fichiers, la désactivation des comptes et la limitation des tentatives.

Attention : les tests sont étatful. Ils créent des données, modifient le mot de passe administrateur vers `Nouveau@2026` et peuvent déclencher la limitation de connexion. Réinitialiser ou préparer une base de test dédiée avant une nouvelle exécution.

## Structure du projet

```text
database/        Schéma SQL, initialisation et données de démonstration
public/          Ressources statiques : CSS et JavaScript navigateur
src/
  app.js         Configuration Express, sessions, sécurité et démarrage
  config/        Connexion MySQL
  controllers/   Logique métier des routes
  middlewares/   Authentification, autorisations et téléversements
  models/         Requêtes SQL
  routes/         Déclaration des routes HTTP
  sockets/       Logique Socket.IO et présence
  utils/         Validation et formatage
  views/         Pages EJS
tests/           Tests d'intégration
uploads/         Photos et fichiers téléversés (non versionnés)
```

Tous les fichiers applicatifs contiennent des commentaires de guidage en français. Les commentaires expliquent notamment les responsabilités des modules, les choix de sécurité et les flux importants.

## Événements Socket.IO

| Client → serveur | Serveur → clients |
|---|---|
| `general:envoyer` / `modifier` / `supprimer` / `saisie` | `general:nouveau` / `modifie` / `supprime` / `saisie` |
| `prive:envoyer` / `modifier` / `supprimer` / `lu` / `saisie` | `prive:nouveau` / `modifie` / `supprime` / `lu` / `lu-moi` / `saisie` |
| Connexion / déconnexion | `presence:maj`, `utilisateurs:maj`, `compte:desactive` |

## Versionnage Git

Branch principale : `main`.

Workflow conseillé :

```bash
git status
git add .
git commit -m "Description claire de la modification"
git pull --rebase origin main
git push origin main
```

Avant un commit :

- vérifier que `.env` et `node_modules/` ne sont pas suivis ;
- vérifier qu'aucun mot de passe ou secret réel n'est présent ;
- lancer les tests applicatifs adaptés ;
- écrire un message de commit explicite.

Dépôt distant configuré :

```text
https://github.com/SD-NetworkHacker/Projet-L2-Messagerie.git
```

Pour cloner le dépôt :

```bash
git clone https://github.com/SD-NetworkHacker/Projet-L2-Messagerie.git
cd Projet-L2-Messagerie
npm install
copy .env.example .env
```

Pour récupérer les dernières modifications :

```bash
git pull origin main
```

## Dépannage

- `ECONNREFUSED` : MySQL n'est pas démarré ou `DB_HOST`/`DB_PORT` sont incorrects.
- `Access denied for user` : vérifier `DB_USER` et `DB_PASSWORD`.
- `SESSION_SECRET manquant` : copier `.env.example` vers `.env` et renseigner un secret.
- Trop de tentatives : attendre la fenêtre configurée ou redémarrer le serveur pour réinitialiser le compteur mémoire.
- Port 3000 occupé : modifier `PORT` dans `.env`.
