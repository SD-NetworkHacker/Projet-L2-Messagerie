// Transforme une ligne SQL en objet "message" unifié, envoyé aux clients (HTTP ou Socket.IO).
// Un message supprimé n'expose jamais son contenu ni son fichier.
const IMAGES_AUTORISEES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

function formaterMessage(ligne, portee) {
  const supprime = !!ligne.supprime;
  const message = {
    id: ligne.id,
    portee, // 'general' ou 'prive'
    type: ligne.type || 'utilisateur',
    auteur: ligne.auteur_id
      ? { id: ligne.auteur_id, prenom: ligne.auteur_prenom, nom: ligne.auteur_nom, photo: ligne.auteur_photo }
      : null,
    destinataireId: ligne.destinataire_id || null,
    contenu: supprime ? '' : ligne.contenu,
    fichier: null,
    modifie: !!ligne.modifie,
    supprime,
    lu: !!ligne.lu,
    date: ligne.cree_le,
  };
  if (!supprime && ligne.fichier_stocke) {
    message.fichier = {
      nom: ligne.fichier_nom,
      url: `/fichiers/${portee}/${ligne.id}`,
      image: IMAGES_AUTORISEES.includes(ligne.fichier_mime),
    };
  }
  return message;
}

module.exports = { formaterMessage, IMAGES_AUTORISEES };
