// Registre des utilisateurs en ligne : userId -> ensemble des identifiants de sockets.
// Un utilisateur avec plusieurs onglets ouverts a plusieurs sockets : il reste "en ligne"
// tant qu'au moins un onglet est ouvert.
const connexions = new Map();

// Renvoie true si c'est la PREMIÈRE connexion de cet utilisateur (passage hors ligne -> en ligne).
function ajouter(userId, socketId) {
  if (!connexions.has(userId)) connexions.set(userId, new Set());
  connexions.get(userId).add(socketId);
  return connexions.get(userId).size === 1;
}

// Renvoie true si c'était la DERNIÈRE connexion (passage en ligne -> hors ligne).
function retirer(userId, socketId) {
  const sockets = connexions.get(userId);
  if (!sockets) return false;
  sockets.delete(socketId);
  if (sockets.size === 0) { connexions.delete(userId); return true; }
  return false;
}

const estEnLigne = (userId) => connexions.has(userId);

module.exports = { ajouter, retirer, estEnLigne };
