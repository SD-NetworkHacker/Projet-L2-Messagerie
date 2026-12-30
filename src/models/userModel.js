// Modèle Utilisateur : toutes les requêtes SQL liées à la table `utilisateurs`.
const { db } = require('../config/db');

// Champs que l'on peut exposer (jamais le hash du mot de passe).
const CHAMPS = `id, nom, prenom, email, identifiant, photo, role, statut,
                doit_changer_mdp, derniere_connexion, cree_le`;

async function trouverParId(id) {
  const [lignes] = await db.query(`SELECT ${CHAMPS} FROM utilisateurs WHERE id = ?`, [id]);
  return lignes[0] || null;
}

// Utilisé uniquement pour la connexion : renvoie aussi le hash.
async function trouverPourConnexion(identifiant) {
  const [lignes] = await db.query(
    `SELECT ${CHAMPS}, mot_de_passe FROM utilisateurs WHERE identifiant = ?`,
    [identifiant]
  );
  return lignes[0] || null;
}

async function trouverHash(id) {
  const [lignes] = await db.query('SELECT mot_de_passe FROM utilisateurs WHERE id = ?', [id]);
  return lignes[0] ? lignes[0].mot_de_passe : null;
}

async function lister() {
  const [lignes] = await db.query(`SELECT ${CHAMPS} FROM utilisateurs ORDER BY nom, prenom`);
  return lignes;
}

// Utilisateurs avec lesquels on peut discuter : comptes actifs, hors soi-même.
async function listerInterlocuteurs(moiId) {
  const [lignes] = await db.query(
    `SELECT id, nom, prenom, photo, role, derniere_connexion
       FROM utilisateurs WHERE statut = 'actif' AND id <> ? ORDER BY prenom, nom`,
    [moiId]
  );
  return lignes;
}

// Vrai si l'identifiant ou l'email est déjà pris par un autre compte.
async function conflitIdentite({ identifiant, email }, exclureId = 0) {
  const [lignes] = await db.query(
    'SELECT identifiant, email FROM utilisateurs WHERE (identifiant = ? OR email = ?) AND id <> ?',
    [identifiant, email, exclureId]
  );
  const erreurs = {};
  for (const l of lignes) {
    if (l.identifiant.toLowerCase() === identifiant.toLowerCase()) erreurs.identifiant = 'Cet identifiant est déjà utilisé.';
    if (l.email.toLowerCase() === email.toLowerCase()) erreurs.email = 'Cet email est déjà utilisé.';
  }
  return erreurs;
}

async function creer({ nom, prenom, email, identifiant, hash, photo, doitChanger = true }) {
  const [res] = await db.query(
    `INSERT INTO utilisateurs (nom, prenom, email, identifiant, mot_de_passe, photo, role, statut, doit_changer_mdp)
     VALUES (?, ?, ?, ?, ?, ?, 'utilisateur', 'actif', ?)`,
    [nom, prenom, email, identifiant, hash, photo || null, doitChanger ? 1 : 0]
  );
  return res.insertId;
}

async function modifier(id, { nom, prenom, email, identifiant, photo }) {
  await db.query(
    `UPDATE utilisateurs SET nom = ?, prenom = ?, email = ?, identifiant = ?,
            photo = COALESCE(?, photo) WHERE id = ?`,
    [nom, prenom, email, identifiant, photo || null, id]
  );
}

async function changerStatut(id, statut) {
  await db.query('UPDATE utilisateurs SET statut = ? WHERE id = ?', [statut, id]);
}

async function changerMotDePasse(id, hash, doitChanger) {
  await db.query('UPDATE utilisateurs SET mot_de_passe = ?, doit_changer_mdp = ? WHERE id = ?', [
    hash, doitChanger ? 1 : 0, id,
  ]);
}

async function majDerniereConnexion(id) {
  await db.query('UPDATE utilisateurs SET derniere_connexion = NOW() WHERE id = ?', [id]);
  const [l] = await db.query('SELECT derniere_connexion FROM utilisateurs WHERE id = ?', [id]);
  return l[0].derniere_connexion;
}

module.exports = {
  trouverParId, trouverPourConnexion, trouverHash, lister, listerInterlocuteurs,
  conflitIdentite, creer, modifier, changerStatut, changerMotDePasse, majDerniereConnexion,
};
