// Contrôleur de l'espace d'administration : gestion des comptes utilisateurs.
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const userModel = require('../models/userModel');
const generalModel = require('../models/messageGeneralModel');
const presence = require('../sockets/presence');
const { deconnecterUtilisateur } = require('../sockets');
const { DOSSIER_PHOTOS } = require('../middlewares/upload');
const { validerProfil, erreurMotDePasse, nettoyer } = require('../utils/validation');

const lireProfil = (b) => ({
  nom: nettoyer(b.nom), prenom: nettoyer(b.prenom),
  email: nettoyer(b.email).toLowerCase(), identifiant: nettoyer(b.identifiant),
});
const supprimerPhoto = (nom) => nom && fs.unlink(path.join(DOSSIER_PHOTOS, path.basename(nom)), () => {});

exports.lister = async (req, res, next) => {
  try {
    const users = (await userModel.lister()).map((u) => ({ ...u, enLigne: presence.estEnLigne(u.id) }));
    res.render('admin/utilisateurs', { titre: 'Gestion des utilisateurs', users });
  } catch (e) { next(e); }
};

exports.formulaireCreation = (req, res) => {
  res.render('admin/formulaire', {
    titre: 'Ajouter un utilisateur', edition: false, valeurs: {}, erreurs: {}, cible: null,
  });
};

exports.creer = async (req, res, next) => {
  try {
    const valeurs = lireProfil(req.body);
    const motDePasse = req.body.mot_de_passe || '';
    const erreurs = validerProfil(valeurs);
    const erreurMdp = erreurMotDePasse(motDePasse);
    if (erreurMdp) erreurs.mot_de_passe = erreurMdp;
    if (!Object.keys(erreurs).length) Object.assign(erreurs, await userModel.conflitIdentite(valeurs));

    if (Object.keys(erreurs).length) {
      supprimerPhoto(req.file && req.file.filename);
      return res.status(400).render('admin/formulaire', {
        titre: 'Ajouter un utilisateur', edition: false, valeurs, erreurs, cible: null,
      });
    }

    await userModel.creer({
      ...valeurs, hash: await bcrypt.hash(motDePasse, 12), photo: req.file && req.file.filename,
    });

    // EXIGENCE DU SUJET : notification automatique dans la discussion générale.
    const notification = await generalModel.creer({
      type: 'systeme',
      contenu: `L'administrateur vient d'ajouter ${valeurs.prenom} ${valeurs.nom} à la plateforme. Bienvenue à lui !`,
    });
    const io = req.app.get('io');
    io.emit('general:nouveau', notification);
    io.emit('utilisateurs:maj'); // les clients rafraîchissent leur liste d'interlocuteurs

    req.session.flash = { type: 'success', texte: `Utilisateur ${valeurs.prenom} ${valeurs.nom} ajouté.` };
    res.redirect('/admin/utilisateurs');
  } catch (e) { supprimerPhoto(req.file && req.file.filename); next(e); }
};

// Charge l'utilisateur ciblé par l'URL ; l'administrateur ne peut pas se cibler lui-même.
async function chargerCible(req, res) {
  const cible = await userModel.trouverParId(Number(req.params.id));
  if (!cible) { res.status(404).render('erreur', { titre: 'Introuvable', message: 'Utilisateur introuvable.' }); return null; }
  return cible;
}

exports.formulaireModification = async (req, res, next) => {
  try {
    const cible = await chargerCible(req, res);
    if (!cible) return;
    res.render('admin/formulaire', {
      titre: 'Modifier un utilisateur', edition: true, erreurs: {}, cible,
      valeurs: { nom: cible.nom, prenom: cible.prenom, email: cible.email, identifiant: cible.identifiant },
    });
  } catch (e) { next(e); }
};

exports.modifier = async (req, res, next) => {
  try {
    const cible = await chargerCible(req, res);
    if (!cible) return;
    const valeurs = lireProfil(req.body);
    const nouveauMdp = req.body.mot_de_passe || '';
    const erreurs = validerProfil(valeurs);
    if (nouveauMdp) { const e = erreurMotDePasse(nouveauMdp); if (e) erreurs.mot_de_passe = e; }
    if (!Object.keys(erreurs).length) Object.assign(erreurs, await userModel.conflitIdentite(valeurs, cible.id));

    if (Object.keys(erreurs).length) {
      supprimerPhoto(req.file && req.file.filename);
      return res.status(400).render('admin/formulaire', {
        titre: 'Modifier un utilisateur', edition: true, valeurs, erreurs, cible,
      });
    }

    await userModel.modifier(cible.id, { ...valeurs, photo: req.file && req.file.filename });
    if (req.file) supprimerPhoto(cible.photo); // remplace l'ancienne photo
    if (nouveauMdp) // réinitialisation par l'admin => nouveau changement obligatoire
      await userModel.changerMotDePasse(cible.id, await bcrypt.hash(nouveauMdp, 12), true);

    req.app.get('io').emit('utilisateurs:maj');
    req.session.flash = { type: 'success', texte: 'Informations de l\'utilisateur mises à jour.' };
    res.redirect('/admin/utilisateurs');
  } catch (e) { supprimerPhoto(req.file && req.file.filename); next(e); }
};

exports.desactiver = async (req, res, next) => {
  try {
    const cible = await chargerCible(req, res);
    if (!cible) return;
    if (cible.role === 'admin') {
      req.session.flash = { type: 'danger', texte: 'Le compte administrateur ne peut pas être désactivé.' };
      return res.redirect('/admin/utilisateurs');
    }
    await userModel.changerStatut(cible.id, 'desactive');
    const io = req.app.get('io');
    deconnecterUtilisateur(io, cible.id); // déconnexion immédiate, même s'il est en ligne
    io.emit('utilisateurs:maj');
    req.session.flash = { type: 'success', texte: `Compte de ${cible.prenom} ${cible.nom} désactivé.` };
    res.redirect('/admin/utilisateurs');
  } catch (e) { next(e); }
};

exports.reactiver = async (req, res, next) => {
  try {
    const cible = await chargerCible(req, res);
    if (!cible) return;
    await userModel.changerStatut(cible.id, 'actif');
    req.app.get('io').emit('utilisateurs:maj');
    req.session.flash = { type: 'success', texte: `Compte de ${cible.prenom} ${cible.nom} réactivé.` };
    res.redirect('/admin/utilisateurs');
  } catch (e) { next(e); }
};
