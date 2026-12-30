# Application web de messagerie instantanée

Projet L2 UNCHK G10 - Cours Framework Coté Server. Application de messagerie en temps réel : discussion générale, messages privés, espace d'administration.

**Technologies :** Node.js · Express.js · EJS · Socket.IO · MySQL · express-session · bcryptjs · Bootstrap 5

## Utiliser le dépôt GitHub

```bash
# Cloner le dépôt
git clone https://github.com/SD-NetworkHacker/Projet-L2-Messagerie.git
cd Projet-L2-Messagerie

# Installer les dépendances
npm install

# Récupérer les dernières modifications
git pull origin main

# Envoyer ses modifications vers GitHub
git add .
git commit -m "Description des modifications"
git push origin main
```

Si vous avez déjà cloné le dépôt, placez-vous dans son dossier puis utilisez `git pull origin main` pour récupérer les dernières modifications.

## Fonctionnalités

- **Inscription libre** (page /inscription) avec connexion automatique et notification dans la discussion générale ; désactivable avec `INSCRIPTION_OUVERTE=false` dans `.env`
- Connexion sécurisée, rôles (administrateur / utilisateur), changement de mot de passe obligatoire à la première connexion
- Espace admin : ajouter, lister, modifier, désactiver / réactiver des comptes (avec photo)
- Notification automatique dans la discussion générale à chaque ajout d'utilisateur
- Discussion générale en temps réel, historique paginé (50 messages, chargement des anciens au défilement)
- Messagerie privée confidentielle : historique, messages non lus, accusés de lecture, notifications
- Statut en ligne / hors ligne (multi-onglets) et date de dernière connexion
- Bonus : « en train d'écrire », modification / suppression de messages, emojis, partage de fichiers (10 Mo)
- Sécurité : sessions en base, limitation des tentatives de connexion, en-têtes Helmet, protection XSS, contrôle d'accès aux fichiers et aux conversations

## Prérequis (Windows)

1. **Node.js 18 ou plus** : https://nodejs.org (vérifier avec `node -v`)
2. **MySQL 8** (ou MariaDB) en cours d'exécution : MySQL Installer ou XAMPP
3. VS Code (facultatif)

## Installation

Ouvrir un terminal dans le dossier du projet, puis :

```bash
npm install
copy .env.example .env
```

Éditer le fichier `.env` :
- `DB_USER` / `DB_PASSWORD` : identifiants MySQL (sous XAMPP : `root` et mot de passe vide)
- `SESSION_SECRET` : une longue chaîne aléatoire
- `ADMIN_IDENTIFIANT` / `ADMIN_MOT_DE_PASSE` : compte de l'administrateur
- `INSCRIPTION_OUVERTE` : `true` pour autoriser les utilisateurs à créer eux-mêmes leur compte, `false` pour que seul l'administrateur le puisse

## Création de la base de données

Deux méthodes au choix :

```bash
npm run init-db                          # méthode 1 : exécute database/schema.sql via Node
mysql -u root -p < database/schema.sql   # méthode 2 : avec le client MySQL
```

Puis créer l'administrateur unique :

```bash
npm run seed         # administrateur uniquement
npm run seed:demo    # administrateur + 4 comptes de démonstration (mot de passe : Demo@2026)
```

## Lancement

```bash
npm start            # ou : npm run dev (redémarrage automatique)
```

Ouvrir http://localhost:3000. Première connexion de l'administrateur : identifiant et mot de passe du `.env`, puis changement de mot de passe obligatoire.

## Scénario de démonstration

1. Se connecter en `admin`, changer le mot de passe, ouvrir **Administration** et ajouter un utilisateur.
2. Ouvrir un 2e navigateur (ou une fenêtre privée) et se connecter avec `mdiop` / `Demo@2026`.
3. Observer la notification d'arrivée dans la discussion générale, puis échanger des messages en direct.
4. Envoyer un message privé : badge « non lu », puis coches bleues quand il est lu.
5. Désactiver un compte connecté depuis l'espace admin : il est déconnecté immédiatement.

## Tests automatisés

Serveur lancé et base initialisée avec `npm run seed:demo` :

```bash
npm run test:integration
```

44 vérifications : authentification, rôles, temps réel, confidentialité, fichiers, désactivation, limitation des tentatives. Le test modifie le mot de passe de l'admin (→ `Nouveau@2026`) et bloque brièvement la limitation de connexion : relancer le serveur ensuite.

## Structure du projet (MVC)

```
database/        schema.sql, init-db.js, seed.js
src/
  app.js         point d'entrée (Express, session, Helmet, Socket.IO)
  config/        connexion MySQL
  middlewares/   auth (connexion, rôles), upload (multer)
  models/        requêtes SQL (utilisateurs, messages généraux, messages privés)
  controllers/   logique métier (auth, admin, chat)
  routes/        déclaration des routes
  sockets/       Socket.IO (index.js) et registre de présence
  views/         pages EJS (connexion, chat, admin)
  utils/         validation, formatage des messages
public/          CSS et JavaScript client (chat.js)
uploads/         photos et fichiers joints
tests/           test d'intégration
```

## Événements Socket.IO

| Client → serveur | Serveur → clients |
|---|---|
| `general:envoyer` / `modifier` / `supprimer` / `saisie` | `general:nouveau` / `modifie` / `supprime` / `saisie` |
| `prive:envoyer` / `modifier` / `supprimer` / `lu` / `saisie` | `prive:nouveau` / `modifie` / `supprime` / `lu` / `lu-moi` / `saisie` |
| (connexion / déconnexion) | `presence:maj`, `utilisateurs:maj`, `compte:desactive` |

## Dépannage

- **`ECONNREFUSED`** : MySQL n'est pas démarré ou `DB_HOST` / `DB_PORT` sont incorrects.
- **`Access denied for user`** : vérifier `DB_USER` et `DB_PASSWORD` dans `.env`.
- **Message « Trop de tentatives »** : attendre 15 minutes ou relancer le serveur (compteur en mémoire).
- **Port 3000 occupé** : changer `PORT` dans `.env`.
