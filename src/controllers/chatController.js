// Contrôleur de la messagerie : page de chat, API JSON (historique, utilisateurs), fichiers joints.
const fs = require('fs');
const path = require('path');
const userModel = require('../models/userModel');
const generalModel = require('../models/messageGeneralModel');
const priveModel = require('../models/messagePriveModel');
const presence = require('../sockets/presence');
const { DOSSIER_FICHIERS } = require('../middlewares/upload');
const { IMAGES_AUTORISEES } = require('../utils/format');

const salle = (id) => `user:${id}`;
const LIMITE = 50;

exports.afficherChat = (req, res) => {
  res.render('chat', { titre: 'Messagerie' });
};

// Liste des interlocuteurs avec statut en ligne, dernière connexion et messages non lus.
exports.listerUtilisateurs = async (req, res, next) => {
  try {
    const [users, nonLus] = await Promise.all([
      userModel.listerInterlocuteurs(req.user.id),
      priveModel.compterNonLus(req.user.id),
    ]);
    res.json(users.map((u) => ({
      id: u.id, prenom: u.prenom, nom: u.nom, photo: u.photo, role: u.role,
      enLigne: presence.estEnLigne(u.id),
      derniereConnexion: u.derniere_connexion,
      nonLus: nonLus[u.id] || 0,
    })));
  } catch (e) { next(e); }
};

const lireCurseur = (req) => ({
  avant: Number(req.query.avant) || null,
  limite: LIMITE,
});

exports.historiqueGeneral = async (req, res, next) => {
  try { res.json(await generalModel.lister(lireCurseur(req))); } catch (e) { next(e); }
};

// L'historique est TOUJOURS calculé entre l'utilisateur connecté et l'interlocuteur demandé :
// impossible de consulter la conversation de deux autres personnes.
exports.historiquePrive = async (req, res, next) => {
  try {
    const autreId = Number(req.params.id);
    const autre = await userModel.trouverParId(autreId);
    if (!autre || autreId === req.user.id) return res.status(404).json({ erreur: 'Utilisateur introuvable.' });
    res.json(await priveModel.lister(req.user.id, autreId, lireCurseur(req)));
  } catch (e) { next(e); }
};

// Décrit le fichier reçu par multer (le nom d'origine arrive en latin1 : on le remet en UTF-8).
function decrireFichier(file) {
  return {
    nom: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 250),
    stocke: file.filename,
    mime: file.mimetype,
  };
}
const supprimerDuDisque = (file) => file && fs.unlink(file.path, () => {});

exports.envoyerFichierGeneral = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ erreur: 'Aucun fichier reçu.' });
    const legende = typeof req.body.contenu === 'string' ? req.body.contenu.trim() : '';
    const message = await generalModel.creer({
      utilisateurId: req.user.id, contenu: legende, fichier: decrireFichier(req.file),
    });
    req.app.get('io').emit('general:nouveau', message);
    res.json({ ok: true });
  } catch (e) { supprimerDuDisque(req.file); next(e); }
};

exports.envoyerFichierPrive = async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ erreur: 'Aucun fichier reçu.' });
    const dest = await userModel.trouverParId(Number(req.params.id));
    if (!dest || dest.statut !== 'actif' || dest.id === req.user.id) {
      supprimerDuDisque(req.file);
      return res.status(404).json({ erreur: 'Destinataire invalide.' });
    }
    const legende = typeof req.body.contenu === 'string' ? req.body.contenu.trim() : '';
    const message = await priveModel.creer({
      expediteurId: req.user.id, destinataireId: dest.id, contenu: legende, fichier: decrireFichier(req.file),
    });
    req.app.get('io').to(salle(req.user.id)).to(salle(dest.id)).emit('prive:nouveau', message);
    res.json({ ok: true });
  } catch (e) { supprimerDuDisque(req.file); next(e); }
};

// Téléchargement d'un fichier joint, avec contrôle d'accès :
// - discussion générale : tout utilisateur connecté ;
// - message privé : uniquement l'expéditeur ou le destinataire.
exports.telechargerFichier = async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const ligne = req.params.portee === 'prive' ? await priveModel.trouver(id) : await generalModel.trouver(id);
    if (!ligne || ligne.supprime || !ligne.fichier_stocke) return res.status(404).send('Fichier introuvable.');
    if (req.params.portee === 'prive' && ![ligne.expediteur_id, ligne.destinataire_id].includes(req.user.id))
      return res.status(403).send('Accès refusé.');

    const chemin = path.join(DOSSIER_FICHIERS, path.basename(ligne.fichier_stocke));
    // Les images sûres s'affichent dans la page ; tout le reste est forcé en téléchargement
    // (évite qu'un fichier HTML ou SVG envoyé par un utilisateur s'exécute dans le navigateur).
    const enLigne = IMAGES_AUTORISEES.includes(ligne.fichier_mime);
    res.type(enLigne ? ligne.fichier_mime : 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${enLigne ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(ligne.fichier_nom)}`
    );
    res.sendFile(chemin, (err) => err && !res.headersSent && next(err));
  } catch (e) { next(e); }
};
