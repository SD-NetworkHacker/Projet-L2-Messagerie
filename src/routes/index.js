// Déclaration de toutes les routes de l'application.
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const path = require('path');
const auth = require('../middlewares/auth');
const upload = require('../middlewares/upload');
const authCtrl = require('../controllers/authController');
const adminCtrl = require('../controllers/adminController');
const chatCtrl = require('../controllers/chatController');

const router = express.Router();
const { exigerConnexion, exigerAdmin, visiteurSeulement } = auth;

// Limitation des tentatives de connexion (protection contre le « brute force »).
// Seules les tentatives ÉCHOUÉES sont comptées (skipSuccessfulRequests).
const limiteurConnexion = rateLimit({
  windowMs: (Number(process.env.LOGIN_FENETRE_MINUTES) || 15) * 60 * 1000,
  limit: Number(process.env.LOGIN_MAX_TENTATIVES) || 5,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) =>
    res.status(429).render('connexion', {
      titre: 'Connexion',
      identifiant: '',
      erreur: `Trop de tentatives échouées. Réessayez dans ${Number(process.env.LOGIN_FENETRE_MINUTES) || 15} minutes.`,
    }),
});

// Limitation des inscriptions (10 par heure et par adresse IP) + option activable dans .env.
const limiteurInscription = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  handler: (req, res) => res.status(429).render('erreur', {
    titre: 'Trop d\'inscriptions', message: 'Trop de créations de compte depuis cette adresse. Réessayez plus tard.' }),
});
const inscriptionOuverte = (req, res, next) =>
  res.locals.inscriptionOuverte ? next()
    : res.status(403).render('erreur', { titre: 'Inscription fermée', message: 'Les inscriptions sont désactivées : contactez l\'administrateur.' });

// --- Accueil ---
router.get('/', (req, res) => {
  if (!req.user) return res.redirect('/connexion');
  res.redirect(req.user.role === 'admin' ? '/admin/utilisateurs' : '/chat');
});

// --- Authentification ---
router.get('/connexion', visiteurSeulement, authCtrl.afficherConnexion);
router.post('/connexion', visiteurSeulement, limiteurConnexion, authCtrl.connecter);
router.get('/inscription', visiteurSeulement, inscriptionOuverte, authCtrl.afficherInscription);
router.post('/inscription', visiteurSeulement, inscriptionOuverte, limiteurInscription, authCtrl.inscrire);
router.post('/deconnexion', authCtrl.deconnecter);
router.get('/mot-de-passe', exigerConnexion, authCtrl.afficherChangementMdp);
router.post('/mot-de-passe', exigerConnexion, authCtrl.changerMdp);

// --- Messagerie (page + API JSON) ---
router.get('/chat', exigerConnexion, chatCtrl.afficherChat);
router.get('/api/utilisateurs', exigerConnexion, chatCtrl.listerUtilisateurs);
router.get('/api/general/messages', exigerConnexion, chatCtrl.historiqueGeneral);
router.post('/api/general/fichier', exigerConnexion, upload.fichier, chatCtrl.envoyerFichierGeneral);
router.get('/api/prive/:id/messages', exigerConnexion, chatCtrl.historiquePrive);
router.post('/api/prive/:id/fichier', exigerConnexion, upload.fichier, chatCtrl.envoyerFichierPrive);
router.get('/fichiers/:portee(general|prive)/:id', exigerConnexion, chatCtrl.telechargerFichier);
router.use('/photos', exigerConnexion, express.static(upload.DOSSIER_PHOTOS)); // photos de profil

// --- Espace d'administration (protégé : connexion + rôle admin) ---
const admin = express.Router();
admin.use(exigerConnexion, exigerAdmin);
admin.get('/utilisateurs', adminCtrl.lister);
admin.get('/utilisateurs/nouveau', adminCtrl.formulaireCreation);
admin.post('/utilisateurs', upload.photo, adminCtrl.creer);
admin.get('/utilisateurs/:id/modifier', adminCtrl.formulaireModification);
admin.post('/utilisateurs/:id/modifier', upload.photo, adminCtrl.modifier);
admin.post('/utilisateurs/:id/desactiver', adminCtrl.desactiver);
admin.post('/utilisateurs/:id/reactiver', adminCtrl.reactiver);
router.use('/admin', admin);

module.exports = router;
