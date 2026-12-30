// Fonctions de validation réutilisées par les contrôleurs.
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const REGEX_IDENTIFIANT = /^[a-zA-Z0-9._-]{3,30}$/;

// Règle de mot de passe : 8 caractères minimum, au moins une lettre et un chiffre.
function erreurMotDePasse(mdp) {
  if (!mdp || mdp.length < 8) return 'Le mot de passe doit contenir au moins 8 caractères.';
  if (!/[A-Za-z]/.test(mdp) || !/\d/.test(mdp)) return 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  return null;
}

// Valide les champs d'un profil utilisateur (création ou modification par l'admin).
function validerProfil({ nom, prenom, email, identifiant }) {
  const erreurs = {};
  if (!nom) erreurs.nom = 'Le nom est obligatoire.';
  if (!prenom) erreurs.prenom = 'Le prénom est obligatoire.';
  if (!email || !REGEX_EMAIL.test(email)) erreurs.email = 'Adresse email invalide.';
  if (!identifiant || !REGEX_IDENTIFIANT.test(identifiant))
    erreurs.identifiant = '3 à 30 caractères : lettres, chiffres, point, tiret ou underscore.';
  return erreurs;
}

const nettoyer = (v) => (typeof v === 'string' ? v.trim() : '');

module.exports = { erreurMotDePasse, validerProfil, nettoyer };
