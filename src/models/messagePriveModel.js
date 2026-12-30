// Modèle de la messagerie privée (table `messages_prives`).
// CONFIDENTIALITÉ : toutes les requêtes filtrent sur l'identifiant de l'utilisateur connecté.
// Aucune fonction ne permet de lire la conversation de deux AUTRES personnes (même pour l'admin).
const { db } = require('../config/db');
const { formaterMessage } = require('../utils/format');

const SELECT = `SELECT m.*, u.id AS auteur_id, u.prenom AS auteur_prenom,
                       u.nom AS auteur_nom, u.photo AS auteur_photo
                  FROM messages_prives m
                  JOIN utilisateurs u ON u.id = m.expediteur_id`;

async function trouver(id) {
  const [l] = await db.query(`${SELECT} WHERE m.id = ?`, [id]);
  return l[0] || null;
}

async function trouverFormate(id) {
  const ligne = await trouver(id);
  return ligne ? formaterMessage(ligne, 'prive') : null;
}

async function lister(moiId, autreId, { avant = null, limite = 50 }) {
  const params = [moiId, autreId, autreId, moiId];
  let filtre = '';
  if (avant) { filtre = 'AND m.id < ?'; params.push(avant); }
  params.push(limite + 1);
  const [lignes] = await db.query(
    `${SELECT}
      WHERE ((m.expediteur_id = ? AND m.destinataire_id = ?)
          OR (m.expediteur_id = ? AND m.destinataire_id = ?)) ${filtre}
      ORDER BY m.id DESC LIMIT ?`,
    params
  );
  const encore = lignes.length > limite;
  return {
    messages: lignes.slice(0, limite).reverse().map((l) => formaterMessage(l, 'prive')),
    encore,
  };
}

async function creer({ expediteurId, destinataireId, contenu, fichier = null }) {
  const [res] = await db.query(
    `INSERT INTO messages_prives (expediteur_id, destinataire_id, contenu, fichier_nom, fichier_stocke, fichier_mime)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [expediteurId, destinataireId, contenu, fichier && fichier.nom, fichier && fichier.stocke, fichier && fichier.mime]
  );
  return trouverFormate(res.insertId);
}

async function modifier(id, contenu) {
  await db.query('UPDATE messages_prives SET contenu = ?, modifie = 1 WHERE id = ?', [contenu, id]);
  return trouverFormate(id);
}

async function supprimer(id) {
  await db.query('UPDATE messages_prives SET supprime = 1 WHERE id = ?', [id]);
  return trouverFormate(id);
}

// Marque comme lus les messages que `autreId` a envoyés à `moiId`. Renvoie le nombre de lignes modifiées.
async function marquerLus(moiId, autreId) {
  const [res] = await db.query(
    `UPDATE messages_prives SET lu = 1, lu_le = NOW()
      WHERE expediteur_id = ? AND destinataire_id = ? AND lu = 0`,
    [autreId, moiId]
  );
  return res.affectedRows;
}

// Nombre de messages non lus reçus par `moiId`, groupés par expéditeur.
async function compterNonLus(moiId) {
  const [lignes] = await db.query(
    `SELECT expediteur_id, COUNT(*) AS n FROM messages_prives
      WHERE destinataire_id = ? AND lu = 0 AND supprime = 0 GROUP BY expediteur_id`,
    [moiId]
  );
  return Object.fromEntries(lignes.map((l) => [l.expediteur_id, Number(l.n)]));
}

module.exports = { trouver, trouverFormate, lister, creer, modifier, supprimer, marquerLus, compterNonLus };
