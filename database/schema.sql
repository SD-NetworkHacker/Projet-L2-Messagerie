-- =====================================================================
--  Schéma de la base de données — Application de messagerie instantanée
--  SGBD : MySQL 8 (compatible MariaDB 10.4+)
--  Utilisation : mysql -u root -p < database/schema.sql
-- =====================================================================

CREATE DATABASE IF NOT EXISTS messagerie
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE messagerie;

-- ---------------------------------------------------------------------
-- Table des utilisateurs (un seul administrateur, créé par le seed)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS utilisateurs (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nom                VARCHAR(80)  NOT NULL,
  prenom             VARCHAR(80)  NOT NULL,
  email              VARCHAR(150) NOT NULL,
  identifiant        VARCHAR(40)  NOT NULL,
  mot_de_passe       VARCHAR(255) NOT NULL,            -- hash bcrypt, jamais en clair
  photo              VARCHAR(255) NULL,                -- nom du fichier dans uploads/photos
  role               ENUM('admin','utilisateur') NOT NULL DEFAULT 'utilisateur',
  statut             ENUM('actif','desactive')   NOT NULL DEFAULT 'actif',
  doit_changer_mdp   TINYINT(1)   NOT NULL DEFAULT 1,  -- 1 = changement obligatoire à la prochaine connexion
  derniere_connexion DATETIME     NULL,
  cree_le            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_utilisateurs_identifiant (identifiant),
  UNIQUE KEY uq_utilisateurs_email (email),
  CONSTRAINT chk_utilisateurs_mot_de_passe
    CHECK (CHAR_LENGTH(mot_de_passe) >= 60),
  CONSTRAINT chk_utilisateurs_nom_prenom
    CHECK (CHAR_LENGTH(TRIM(nom)) > 0 AND CHAR_LENGTH(TRIM(prenom)) > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Discussion générale (messages des utilisateurs + notifications système)
-- utilisateur_id est NULL uniquement pour une notification système.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages_generaux (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  utilisateur_id  INT UNSIGNED NULL,
  type            ENUM('utilisateur','systeme') NOT NULL DEFAULT 'utilisateur',
  contenu         TEXT NOT NULL,
  fichier_nom     VARCHAR(255) NULL,                   -- nom d'origine du fichier joint
  fichier_stocke  VARCHAR(255) NULL,                   -- nom sur le disque (aléatoire)
  fichier_mime    VARCHAR(100) NULL,
  modifie         TINYINT(1) NOT NULL DEFAULT 0,
  supprime        TINYINT(1) NOT NULL DEFAULT 0,       -- suppression logique
  cree_le         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_generaux_utilisateur (utilisateur_id),
  KEY idx_generaux_cree_le (cree_le),
  CONSTRAINT fk_generaux_utilisateur FOREIGN KEY (utilisateur_id)
    REFERENCES utilisateurs (id) ON DELETE RESTRICT,
  CONSTRAINT chk_generaux_type_auteur
    CHECK (
      (type = 'systeme' AND utilisateur_id IS NULL)
      OR (type = 'utilisateur' AND utilisateur_id IS NOT NULL)
    ),
  CONSTRAINT chk_generaux_contenu
    CHECK (CHAR_LENGTH(TRIM(contenu)) > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Messagerie privée (conversation entre deux utilisateurs)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS messages_prives (
  id               INT UNSIGNED NOT NULL AUTO_INCREMENT,
  expediteur_id    INT UNSIGNED NOT NULL,
  destinataire_id  INT UNSIGNED NOT NULL,
  contenu          TEXT NOT NULL,
  fichier_nom      VARCHAR(255) NULL,
  fichier_stocke   VARCHAR(255) NULL,
  fichier_mime     VARCHAR(100) NULL,
  lu               TINYINT(1) NOT NULL DEFAULT 0,      -- accusé de lecture
  lu_le            DATETIME NULL,
  modifie          TINYINT(1) NOT NULL DEFAULT 0,
  supprime         TINYINT(1) NOT NULL DEFAULT 0,
  cree_le          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_prives_conversation (expediteur_id, destinataire_id, id),
  KEY idx_prives_conversation_inverse (destinataire_id, expediteur_id, id),
  KEY idx_prives_non_lus (destinataire_id, lu),
  KEY idx_prives_cree_le (cree_le),
  CONSTRAINT fk_prives_expediteur  FOREIGN KEY (expediteur_id)   REFERENCES utilisateurs (id) ON DELETE RESTRICT,
  CONSTRAINT fk_prives_destinataire FOREIGN KEY (destinataire_id) REFERENCES utilisateurs (id) ON DELETE RESTRICT,
  CONSTRAINT chk_prives_destinataires
    CHECK (expediteur_id <> destinataire_id),
  CONSTRAINT chk_prives_contenu
    CHECK (CHAR_LENGTH(TRIM(contenu)) > 0)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Sessions (utilisées par express-mysql-session)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  session_id VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  expires    INT UNSIGNED NOT NULL,
  data       MEDIUMTEXT COLLATE utf8mb4_bin,
  PRIMARY KEY (session_id)
) ENGINE=InnoDB;
