// Middlewares d'authentification et de contrôle d'accès.
const userModel = require('../models/userModel');

const estApi = (req) => req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/fichiers');

// 1) Charge l'utilisateur à chaque requête depuis la base (donnée toujours à jour).
//    Si le compte a été désactivé entre-temps, la session est détruite immédiatement.
async function chargerUtilisateur(req, res, next) {
  try {
    res.locals.utilisateur = null;
    if (req.session && req.session.userId) {
      const user = await userModel.trouverParId(req.session.userId);
      if (!user || user.statut !== 'actif') {
        return req.session.destroy(() => {
          res.clearCookie('sid');
          if (estApi(req)) return res.status(401).json({ erreur: 'Session expirée ou compte désactivé.' });
          return res.redirect('/connexion?desactive=1');
        });
      }
      req.user = user;
      res.locals.utilisateur = user;
    }
    next();
  } catch (e) { next(e); }
}

// 2) Exige une session ouverte. Force le changement de mot de passe à la 1re connexion.
function exigerConnexion(req, res, next) {
  if (!req.user) {
    if (estApi(req)) return res.status(401).json({ erreur: 'Authentification requise.' });
    return res.redirect('/connexion');
  }
  if (req.user.doit_changer_mdp && req.path !== '/mot-de-passe') {
    if (estApi(req)) return res.status(403).json({ erreur: 'Vous devez changer votre mot de passe.' });
    return res.redirect('/mot-de-passe');
  }
  next();
}

// 3) Réserve une route à l'administrateur.
function exigerAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).render('erreur', {
      titre: 'Accès refusé',
      message: 'Cette page est réservée à l\'administrateur.',
    });
  }
  next();
}

// 4) Redirige un utilisateur déjà connecté hors de la page de connexion.
function visiteurSeulement(req, res, next) {
  if (req.user) return res.redirect('/');
  next();
}

module.exports = { chargerUtilisateur, exigerConnexion, exigerAdmin, visiteurSeulement };
