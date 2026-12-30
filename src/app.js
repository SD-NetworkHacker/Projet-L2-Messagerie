// Point d'entrée : configure Express, les sessions, la sécurité, puis démarre Socket.IO.
require('dotenv').config({ quiet: true });
const http = require('http');
const path = require('path');
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const helmet = require('helmet');
const { Server } = require('socket.io');

const { pool } = require('./config/db');
const { chargerUtilisateur } = require('./middlewares/auth');
const routes = require('./routes');
const initialiserSockets = require('./sockets');

if (!process.env.SESSION_SECRET) {
  console.error('✘ SESSION_SECRET manquant : copiez .env.example vers .env et renseignez-le.');
  process.exit(1);
}

const app = express();
const serveur = http.createServer(app);
const io = new Server(serveur);
app.set('io', io); // accessible dans les contrôleurs via req.app.get('io')

// --- Moteur de vues EJS ---
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// --- Sécurité : en-têtes HTTP (CSP stricte : aucun script inline) ---
app.use(helmet({
  contentSecurityPolicy: {
    directives: { upgradeInsecureRequests: null }, // l'appli tourne en http en local
  },
}));

// --- Fichiers statiques (Bootstrap et icônes servis en local : pas besoin d'Internet) ---
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/vendor/bootstrap', express.static(path.join(__dirname, '..', 'node_modules', 'bootstrap', 'dist')));
app.use('/vendor/icons', express.static(path.join(__dirname, '..', 'node_modules', 'bootstrap-icons', 'font')));

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// --- Sessions stockées en base MySQL (table `sessions`) ---
const sessionMiddleware = session({
  name: 'sid',
  secret: process.env.SESSION_SECRET,
  store: new MySQLStore({ clearExpired: true, checkExpirationInterval: 15 * 60 * 1000 }, pool),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,            // inaccessible au JavaScript du navigateur
    sameSite: 'lax',           // limite les attaques CSRF
    maxAge: 8 * 60 * 60 * 1000 // 8 heures
  },
});
app.use(sessionMiddleware);

// Messages "flash" (affichés une seule fois après une redirection) + utilisateur courant.
app.use((req, res, next) => {
  res.locals.flash = req.session && req.session.flash;
  if (req.session) delete req.session.flash;
  next();
});
app.use(chargerUtilisateur);
app.use((req, res, next) => { // inscription libre activée par défaut
  res.locals.inscriptionOuverte = process.env.INSCRIPTION_OUVERTE !== 'false';
  next();
});

app.use(routes);

// --- 404 et erreurs ---
app.use((req, res) =>
  res.status(404).render('erreur', { titre: 'Page introuvable', message: 'La page demandée n\'existe pas.' }));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (err && err.name === 'MulterError') { // ex. fichier trop volumineux
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop volumineux.' : 'Fichier invalide.';
    if (req.originalUrl.startsWith('/api')) return res.status(413).json({ erreur: message });
    req.session.flash = { type: 'danger', texte: message };
    return res.redirect('back');
  }
  console.error(err);
  if (req.originalUrl.startsWith('/api')) return res.status(500).json({ erreur: 'Erreur serveur.' });
  res.status(500).render('erreur', { titre: 'Erreur', message: 'Une erreur est survenue sur le serveur.' });
});

// --- Temps réel ---
initialiserSockets(io, sessionMiddleware);

const PORT = Number(process.env.PORT) || 3000;
serveur.listen(PORT, () => console.log(`✔ Application disponible sur http://localhost:${PORT}`));
