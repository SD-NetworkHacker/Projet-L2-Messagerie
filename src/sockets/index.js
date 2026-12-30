// Toute la logique temps réel (Socket.IO) : présence, discussion générale, messages privés.
//
// Rappel du modèle événementiel : le client émet un événement (ex. 'general:envoyer'),
// le serveur le traite, l'enregistre en base puis diffuse un autre événement (ex. 'general:nouveau').
// Chaque utilisateur rejoint une "room" personnelle `user:<id>` : c'est elle qui permet
// d'acheminer un message privé UNIQUEMENT à ses destinataires (toutes leurs fenêtres ouvertes).
const userModel = require('../models/userModel');
const generalModel = require('../models/messageGeneralModel');
const priveModel = require('../models/messagePriveModel');
const presence = require('./presence');

const MAX_CARACTERES = 10000; // garde-fou technique (protège la base), non limitant en usage normal
const salle = (id) => `user:${id}`;

module.exports = function initialiserSockets(io, sessionMiddleware) {
  // Partage de la session Express avec Socket.IO : on sait ainsi QUI est connecté.
  io.engine.use(sessionMiddleware);

  // Middleware d'authentification : refuse la connexion si pas de session valide.
  io.use(async (socket, next) => {
    try {
      const session = socket.request.session;
      if (!session || !session.userId) return next(new Error('non_authentifie'));
      const user = await userModel.trouverParId(session.userId);
      if (!user || user.statut !== 'actif' || user.doit_changer_mdp) return next(new Error('non_autorise'));
      socket.data.user = user;
      next();
    } catch (e) { next(e); }
  });

  io.on('connection', (socket) => {
    const moi = socket.data.user;
    socket.join(salle(moi.id));

    // --- Présence : connexion ---
    if (presence.ajouter(moi.id, socket.id)) {
      socket.broadcast.emit('presence:maj', { userId: moi.id, enLigne: true });
    }

    // Vérifie une saisie de message ; renvoie le texte nettoyé ou null.
    const texteValide = (t) => {
      if (typeof t !== 'string') return null;
      const propre = t.trim();
      return propre.length > 0 && propre.length <= MAX_CARACTERES ? propre : null;
    };
    const repondre = (cb, donnees) => typeof cb === 'function' && cb(donnees);

    // =================== DISCUSSION GÉNÉRALE ===================
    socket.on('general:envoyer', async (donnees, cb) => {
      try {
        const contenu = texteValide(donnees && donnees.contenu);
        if (!contenu) return repondre(cb, { ok: false, erreur: 'Message vide ou trop long.' });
        const message = await generalModel.creer({ utilisateurId: moi.id, contenu });
        io.emit('general:nouveau', message); // diffusion à TOUS les utilisateurs connectés
        repondre(cb, { ok: true });
      } catch (e) { console.error(e); repondre(cb, { ok: false, erreur: 'Erreur serveur.' }); }
    });

    socket.on('general:modifier', async (donnees, cb) => {
      try {
        const ligne = await generalModel.trouver(donnees && donnees.id);
        const contenu = texteValide(donnees && donnees.contenu);
        // Seul l'auteur peut modifier son message (et jamais une notification système).
        if (!ligne || ligne.supprime || ligne.type !== 'utilisateur' || ligne.utilisateur_id !== moi.id || !contenu)
          return repondre(cb, { ok: false, erreur: 'Action non autorisée.' });
        io.emit('general:modifie', await generalModel.modifier(ligne.id, contenu));
        repondre(cb, { ok: true });
      } catch (e) { console.error(e); repondre(cb, { ok: false }); }
    });

    socket.on('general:supprimer', async (donnees, cb) => {
      try {
        const ligne = await generalModel.trouver(donnees && donnees.id);
        if (!ligne || ligne.supprime || ligne.type !== 'utilisateur' || ligne.utilisateur_id !== moi.id)
          return repondre(cb, { ok: false, erreur: 'Action non autorisée.' });
        io.emit('general:supprime', await generalModel.supprimer(ligne.id));
        repondre(cb, { ok: true });
      } catch (e) { console.error(e); repondre(cb, { ok: false }); }
    });

    // Indicateur « en train d'écrire » : relayé aux autres, sans passer par la base.
    socket.on('general:saisie', (d) => {
      socket.broadcast.emit('general:saisie', { userId: moi.id, prenom: moi.prenom, enCours: !!(d && d.enCours) });
    });

    // =================== MESSAGERIE PRIVÉE ===================
    socket.on('prive:envoyer', async (donnees, cb) => {
      try {
        const contenu = texteValide(donnees && donnees.contenu);
        const destId = Number(donnees && donnees.destinataireId);
        const dest = destId && destId !== moi.id ? await userModel.trouverParId(destId) : null;
        if (!contenu || !dest || dest.statut !== 'actif')
          return repondre(cb, { ok: false, erreur: 'Message ou destinataire invalide.' });
        const message = await priveModel.creer({ expediteurId: moi.id, destinataireId: dest.id, contenu });
        // Acheminement STRICT : uniquement l'expéditeur (ses autres onglets) et le destinataire.
        io.to(salle(moi.id)).to(salle(dest.id)).emit('prive:nouveau', message);
        repondre(cb, { ok: true });
      } catch (e) { console.error(e); repondre(cb, { ok: false, erreur: 'Erreur serveur.' }); }
    });

    // Modification / suppression : réservées à l'expéditeur du message.
    socket.on('prive:modifier', async (donnees, cb) => {
      try {
        const ligne = await priveModel.trouver(donnees && donnees.id);
        const contenu = texteValide(donnees && donnees.contenu);
        if (!ligne || ligne.supprime || ligne.expediteur_id !== moi.id || !contenu)
          return repondre(cb, { ok: false, erreur: 'Action non autorisée.' });
        const message = await priveModel.modifier(ligne.id, contenu);
        io.to(salle(ligne.expediteur_id)).to(salle(ligne.destinataire_id)).emit('prive:modifie', message);
        repondre(cb, { ok: true });
      } catch (e) { console.error(e); repondre(cb, { ok: false }); }
    });

    socket.on('prive:supprimer', async (donnees, cb) => {
      try {
        const ligne = await priveModel.trouver(donnees && donnees.id);
        if (!ligne || ligne.supprime || ligne.expediteur_id !== moi.id)
          return repondre(cb, { ok: false, erreur: 'Action non autorisée.' });
        const message = await priveModel.supprimer(ligne.id);
        io.to(salle(ligne.expediteur_id)).to(salle(ligne.destinataire_id)).emit('prive:supprime', message);
        repondre(cb, { ok: true });
      } catch (e) { console.error(e); repondre(cb, { ok: false }); }
    });

    // Accusé de lecture : `moi` a lu la conversation avec `avecId`.
    socket.on('prive:lu', async (donnees) => {
      try {
        const avecId = Number(donnees && donnees.avecId);
        if (!avecId) return;
        const modifies = await priveModel.marquerLus(moi.id, avecId);
        if (modifies > 0) {
          io.to(salle(avecId)).emit('prive:lu', { parId: moi.id });      // l'expéditeur voit « Lu »
          io.to(salle(moi.id)).emit('prive:lu-moi', { avecId });         // mes autres onglets effacent le badge
        }
      } catch (e) { console.error(e); }
    });

    socket.on('prive:saisie', (d) => {
      const destId = Number(d && d.destinataireId);
      if (destId) io.to(salle(destId)).emit('prive:saisie', { userId: moi.id, enCours: !!d.enCours });
    });

    // --- Présence : déconnexion ---
    socket.on('disconnect', async () => {
      if (presence.retirer(moi.id, socket.id)) {
        try {
          const derniere = await userModel.majDerniereConnexion(moi.id);
          io.emit('presence:maj', { userId: moi.id, enLigne: false, derniereConnexion: derniere });
        } catch (e) { console.error(e); }
      }
    });
  });
};

// Appelée par l'administrateur quand il désactive un compte : coupe immédiatement ses connexions.
module.exports.deconnecterUtilisateur = (io, userId) => {
  io.in(salle(userId)).emit('compte:desactive');
  io.in(salle(userId)).disconnectSockets(true);
};
