// Contrôleur d'authentification : connexion, déconnexion, changement de mot de passe.
const bcrypt = require('bcryptjs');
const userModel = require('../models/userModel');
const generalModel = require('../models/messageGeneralModel');
const { erreurMotDePasse, validerProfil, nettoyer } = require('../utils/validation');

// Faux hash utilisé quand l'identifiant n'existe pas, pour que le temps de réponse
// soit le même (évite de deviner quels identifiants existent).
const FAUX_HASH = bcrypt.hashSync('mot-de-passe-factice', 12);

exports.afficherConnexion = (req, res) => {
  const erreur = req.query.desactive ? 'Votre session a pris fin ou votre compte est désactivé.' : null;
  res.render('connexion', { titre: 'Connexion', erreur, identifiant: '' });
};

exports.connecter = async (req, res, next) => {
  try {
    const identifiant = nettoyer(req.body.identifiant);
    const motDePasse = typeof req.body.mot_de_passe === 'string' ? req.body.mot_de_passe : '';
    const echec = (msg) =>
      res.status(401).render('connexion', { titre: 'Connexion', erreur: msg, identifiant });

    if (!identifiant || !motDePasse) return echec('Veuillez renseigner votre identifiant et votre mot de passe.');

    const user = await userModel.trouverPourConnexion(identifiant);
    const valide = await bcrypt.compare(motDePasse, user ? user.mot_de_passe : FAUX_HASH);
    if (!user || !valide) return echec('Identifiant ou mot de passe incorrect.');
    if (user.statut !== 'actif') return echec('Votre compte est désactivé. Contactez l\'administrateur.');

    // On régénère l'identifiant de session à la connexion (protection contre la fixation de session).
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = user.id;
      req.session.cookie.maxAge = req.body.se_souvenir === '1'
        ? 30 * 24 * 60 * 60 * 1000
        : 8 * 60 * 60 * 1000;
      req.session.save((err2) => {
        if (err2) return next(err2);
        if (user.doit_changer_mdp) return res.redirect('/mot-de-passe');
        res.redirect(user.role === 'admin' ? '/admin/utilisateurs' : '/chat');
      });
    });
  } catch (e) { next(e); }
};

exports.deconnecter = (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('sid');
    res.redirect('/connexion');
  });
};

exports.afficherChangementMdp = (req, res) => {
  res.render('mot-de-passe', {
    titre: 'Changer le mot de passe', erreur: null, obligatoire: !!req.user.doit_changer_mdp,
  });
};

exports.changerMdp = async (req, res, next) => {
  try {
    const { ancien, nouveau, confirmation } = req.body;
    const rendre = (erreur) =>
      res.status(400).render('mot-de-passe', {
        titre: 'Changer le mot de passe', erreur, obligatoire: !!req.user.doit_changer_mdp,
      });

    const hash = await userModel.trouverHash(req.user.id);
    if (!(await bcrypt.compare(ancien || '', hash))) return rendre('L\'ancien mot de passe est incorrect.');
    const erreur = erreurMotDePasse(nouveau);
    if (erreur) return rendre(erreur);
    if (nouveau !== confirmation) return rendre('La confirmation ne correspond pas au nouveau mot de passe.');
    if (nouveau === ancien) return rendre('Le nouveau mot de passe doit être différent de l\'ancien.');

    await userModel.changerMotDePasse(req.user.id, await bcrypt.hash(nouveau, 12), false);
    req.session.flash = { type: 'success', texte: 'Mot de passe modifié avec succès.' };
    res.redirect(req.user.role === 'admin' ? '/admin/utilisateurs' : '/chat');
  } catch (e) { next(e); }
};

// ===================== INSCRIPTION LIBRE =====================
// Activable / désactivable avec INSCRIPTION_OUVERTE dans le fichier .env.
exports.afficherInscription = (req, res) => {
  res.render('inscription', { titre: 'Inscription', erreurs: {}, valeurs: {} });
};

exports.inscrire = async (req, res, next) => {
  try {
    const valeurs = {
      nom: nettoyer(req.body.nom), prenom: nettoyer(req.body.prenom),
      email: nettoyer(req.body.email).toLowerCase(), identifiant: nettoyer(req.body.identifiant),
    };
    const motDePasse = typeof req.body.mot_de_passe === 'string' ? req.body.mot_de_passe : '';
    const erreurs = validerProfil(valeurs);
    const erreurMdp = erreurMotDePasse(motDePasse);
    if (erreurMdp) erreurs.mot_de_passe = erreurMdp;
    else if (motDePasse !== req.body.confirmation) erreurs.confirmation = 'La confirmation ne correspond pas au mot de passe.';
    if (!Object.keys(erreurs).length) Object.assign(erreurs, await userModel.conflitIdentite(valeurs));
    if (Object.keys(erreurs).length)
      return res.status(400).render('inscription', { titre: 'Inscription', erreurs, valeurs });

    // L'utilisateur a choisi lui-même son mot de passe : pas de changement obligatoire.
    const id = await userModel.creer({
      ...valeurs, hash: await bcrypt.hash(motDePasse, 12), doitChanger: false,
    });

    // Notification automatique dans la discussion générale + rafraîchissement des listes.
    const io = req.app.get('io');
    io.emit('general:nouveau', await generalModel.creer({
      type: 'systeme',
      contenu: `${valeurs.prenom} ${valeurs.nom} vient de rejoindre la plateforme. Bienvenue !`,
    }));
    io.emit('utilisateurs:maj');

    // Connexion automatique après l'inscription.
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.userId = id;
      req.session.flash = { type: 'success', texte: 'Bienvenue ! Votre compte a été créé.' };
      req.session.save((err2) => (err2 ? next(err2) : res.redirect('/chat')));
    });
  } catch (e) { next(e); }
};
