// Configuration de multer pour les photos de profil et les fichiers joints aux messages.
const multer = require('multer');
const path = require('path');
const crypto = require('crypto');

const racine = path.join(__dirname, '..', '..', 'uploads');
exports.DOSSIER_PHOTOS = path.join(racine, 'photos');
exports.DOSSIER_FICHIERS = path.join(racine, 'fichiers');

// Nom aléatoire sur le disque : évite les collisions et les noms malveillants (../, etc.).
const nomAleatoire = (dossier) =>
  multer.diskStorage({
    destination: (req, file, cb) => cb(null, dossier),
    filename: (req, file, cb) =>
      cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase().slice(0, 10)),
  });

exports.photo = multer({
  storage: nomAleatoire(exports.DOSSIER_PHOTOS),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 Mo
  fileFilter: (req, file, cb) =>
    cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
}).single('photo');

exports.fichier = multer({
  storage: nomAleatoire(exports.DOSSIER_FICHIERS),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 Mo
}).single('fichier');
