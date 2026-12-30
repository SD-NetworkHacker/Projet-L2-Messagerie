// Modèle de la discussion générale (table `messages_generaux`).
const { db } = require('../config/db');
const { formaterMessage } = require('../utils/format');

const SELECT = `SELECT m.*, u.id AS auteur_id, u.prenom AS auteur_prenom,
                       u.nom AS auteur_nom, u.photo AS auteur_photo
                  FROM messages_generaux m
             LEFT JOIN utilisateurs u ON u.id = m.utilisateur_id`;

async function trouver(id) {
  const [l] = await db.query(`${SELECT} WHERE m.id = ?`, [id]);
  return l[0] || null;
}

async function trouverFormate(id) {
  const ligne = await trouver(id);
  return ligne ? formaterMessage(ligne, 'general') : null;
}

// Pagination "par curseur" : on récupère `limite` messages plus anciens que `avant`.
async function lister({ avant = null, limite = 50 }) {
  const params = [];
  let where = '';
  if (avant) { where = 'WHERE m.id < ?'; params.push(avant); }
  params.push(limite + 1); // +1 pour savoir s'il reste des messages plus anciens
  const [lignes] = await db.query(`${SELECT} ${where} ORDER BY m.id DESC LIMIT ?`, params);
  const encore = lignes.length > limite;
  const page = lignes.slice(0, limite).reverse(); // ordre chronologique
  return { messages: page.map((l) => formaterMessage(l, 'general')), encore };
}

async function creer({ utilisateurId = null, type = 'utilisateur', contenu, fichier = null }) {
  const [res] = await db.query(
    `INSERT INTO messages_generaux (utilisateur_id, type, contenu, fichier_nom, fichier_stocke, fichier_mime)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [utilisateurId, type, contenu, fichier && fichier.nom, fichier && fichier.stocke, fichier && fichier.mime]
  );
  return trouverFormate(res.insertId);
}

async function modifier(id, contenu) {
  await db.query('UPDATE messages_generaux SET contenu = ?, modifie = 1 WHERE id = ?', [contenu, id]);
  return trouverFormate(id);
}

async function supprimer(id) {
  await db.query('UPDATE messages_generaux SET supprime = 1 WHERE id = ?', [id]);
  return trouverFormate(id);
}

module.exports = { trouver, trouverFormate, lister, creer, modifier, supprimer };
