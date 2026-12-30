// Test d'intégration de bout en bout (serveur déjà lancé sur BASE_URL, base initialisée par `npm run seed:demo`).
// Utilisation : npm run test:integration
// Attention : il crée un utilisateur de test et modifie le mot de passe de l'admin (ADMIN_MOT_DE_PASSE -> Nouveau@2026).
require('dotenv').config({ quiet: true });
const { io } = require('socket.io-client');
const BASE = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
let ok = 0, ko = 0;
const verifier = (nom, condition, detail = '') => {
  if (condition) { ok++; console.log('  ✔', nom); } else { ko++; console.log('  ✘', nom, detail); }
};
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));

// Client HTTP minimal avec "cookie jar"
function client() {
  let cookie = '';
  const appeler = async (methode, url, corps, json = false) => {
    const rep = await fetch(BASE + url, {
      method: methode, redirect: 'manual',
      headers: { cookie, ...(corps && !(corps instanceof FormData) ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
      body: corps instanceof FormData ? corps : corps ? new URLSearchParams(corps) : undefined,
    });
    (rep.headers.getSetCookie() || []).forEach((c) => { cookie = c.split(';')[0]; });
    return { status: rep.status, lieu: rep.headers.get('location'), corps: json ? await rep.json().catch(() => null) : await rep.text() };
  };
  return { get: (u, j) => appeler('GET', u, null, j), post: (u, c, j) => appeler('POST', u, c, j), cookie: () => cookie };
}

function socketPour(c) {
  const s = io(BASE, { extraHeaders: { cookie: c.cookie() }, transports: ['websocket'], reconnection: false });
  s.recus = [];
  s.onAny((evt, ...args) => s.recus.push({ evt, args }));
  return new Promise((res, rej) => { s.on('connect', () => res(s)); s.on('connect_error', rej); });
}
const evenement = (s, nom) => s.recus.filter((r) => r.evt === nom);

(async () => {
  const suffixe = Date.now().toString().slice(-6);
  console.log('\n[1] Authentification et contrôle d\'accès');
  const admin = client();
  let r = await admin.get('/chat');
  verifier('Accès à /chat refusé sans session (redirection)', r.status === 302 && r.lieu.endsWith('/connexion'));
  r = await admin.post('/connexion', { identifiant: 'admin', mot_de_passe: 'mauvais' });
  verifier('Mauvais mot de passe refusé (401)', r.status === 401);
  r = await admin.post('/connexion', { identifiant: 'admin', mot_de_passe: process.env.ADMIN_MOT_DE_PASSE || 'Admin@2026' });
  verifier('Connexion admin OK, redirigée vers le changement de mot de passe obligatoire', r.status === 302 && r.lieu.endsWith('/mot-de-passe'));
  r = await admin.get('/admin/utilisateurs');
  verifier('Admin bloqué tant que le mot de passe n\'est pas changé', r.status === 302 && r.lieu.endsWith('/mot-de-passe'));
  r = await admin.post('/mot-de-passe', { ancien: process.env.ADMIN_MOT_DE_PASSE || 'Admin@2026', nouveau: 'abc', confirmation: 'abc' });
  verifier('Mot de passe faible refusé', r.status === 400);
  r = await admin.post('/mot-de-passe', { ancien: process.env.ADMIN_MOT_DE_PASSE || 'Admin@2026', nouveau: 'Nouveau@2026', confirmation: 'Nouveau@2026' });
  verifier('Changement de mot de passe accepté', r.status === 302 && r.lieu.endsWith('/admin/utilisateurs'));

  console.log('\n[2] Protection de l\'espace administration');
  const mdiop = client();
  await mdiop.post('/connexion', { identifiant: 'mdiop', mot_de_passe: 'Demo@2026' });
  r = await mdiop.get('/admin/utilisateurs');
  verifier('Un utilisateur ordinaire reçoit 403 sur /admin', r.status === 403);
  r = await mdiop.post('/admin/utilisateurs/2/desactiver', {});
  verifier('Un utilisateur ordinaire ne peut pas désactiver un compte (403)', r.status === 403);

  console.log('\n[3] Temps réel : présence, discussion générale, notification d\'ajout');
  const afall = client();
  await afall.post('/connexion', { identifiant: 'afall', mot_de_passe: 'Demo@2026' });
  const sAwa = await socketPour(afall);
  const sMam = await socketPour(mdiop);
  const sMam2 = await socketPour(mdiop); // 2e onglet du même utilisateur
  await attendre(300);
  verifier('Présence : Awa voit Mamadou passer « en ligne »', evenement(sAwa, 'presence:maj').some((e) => e.args[0].enLigne));

  sMam.emit('general:envoyer', { contenu: 'Bonjour à tous ! <b>test</b>' });
  await attendre(400);
  const msgG = evenement(sAwa, 'general:nouveau').pop();
  verifier('Message général reçu en direct par les autres', !!msgG && msgG.args[0].contenu.includes('Bonjour'));
  verifier('Message général contient auteur + date', msgG && msgG.args[0].auteur.prenom === 'Mamadou' && !!msgG.args[0].date);

  const form = new FormData();
  Object.entries({ prenom: 'Test', nom: 'Utilisateur' + suffixe, email: `test${suffixe}@demo.sn`, identifiant: 'test' + suffixe, mot_de_passe: 'Initial1234' }).forEach(([k, v]) => form.append(k, v));
  r = await admin.post('/admin/utilisateurs', form);
  verifier('Admin crée un utilisateur', r.status === 302);
  await attendre(400);
  const notif = evenement(sAwa, 'general:nouveau').pop();
  verifier('Notification système automatique diffusée dans la discussion générale',
    notif && notif.args[0].type === 'systeme' && notif.args[0].contenu.includes('Test Utilisateur' + suffixe) && notif.args[0].contenu.includes('Bienvenue'));
  verifier('Les clients sont invités à rafraîchir la liste des utilisateurs', evenement(sAwa, 'utilisateurs:maj').length > 0);

  r = await admin.post('/admin/utilisateurs', form);
  verifier('Doublon identifiant/email refusé', r.status === 400);

  console.log('\n[4] Messagerie privée : acheminement, confidentialité, lecture');
  const cndiaye = client();
  await cndiaye.post('/connexion', { identifiant: 'cndiaye', mot_de_passe: 'Demo@2026' });
  const sCheikh = await socketPour(cndiaye);
  const users = (await mdiop.get('/api/utilisateurs', true)).corps;
  const idAwa = users.find((u) => u.prenom === 'Awa').id;
  const idMam = (await afall.get('/api/utilisateurs', true)).corps.find((u) => u.prenom === 'Mamadou').id;

  sMam.emit('prive:envoyer', { destinataireId: idAwa, contenu: 'Message secret pour Awa' });
  await attendre(500);
  verifier('Awa reçoit le message privé', evenement(sAwa, 'prive:nouveau').some((e) => e.args[0].contenu.includes('secret')));
  verifier('Le 2e onglet de Mamadou le reçoit aussi', evenement(sMam2, 'prive:nouveau').length === 1);
  verifier('Cheikh (tiers) ne reçoit RIEN', evenement(sCheikh, 'prive:nouveau').length === 0);

  let n = (await afall.get('/api/utilisateurs', true)).corps.find((u) => u.id === idMam).nonLus;
  verifier('Compteur de non lus = 1 pour Awa', n === 1);
  sAwa.emit('prive:lu', { avecId: idMam });
  await attendre(400);
  verifier('Accusé de lecture reçu par Mamadou', evenement(sMam, 'prive:lu').length === 1);
  n = (await afall.get('/api/utilisateurs', true)).corps.find((u) => u.id === idMam).nonLus;
  verifier('Compteur de non lus remis à 0', n === 0);

  const histCheikh = (await cndiaye.get(`/api/prive/${idAwa}/messages`, true)).corps;
  verifier('Cheikh ne voit pas la conversation Mamadou↔Awa dans son historique avec Awa', histCheikh.messages.length === 0);
  const histAwa = (await afall.get(`/api/prive/${idMam}/messages`, true)).corps;
  verifier('Awa retrouve l\'historique avec Mamadou', histAwa.messages.some((m) => m.contenu.includes('secret')));
  const idMessagePrive = histAwa.messages[0].id;
  r = await admin.get(`/api/prive/${idAwa}/messages`, true);
  verifier('L\'admin n\'a aucune voie pour lire la conversation de deux autres personnes', r.corps.messages.length === 0);

  // Fichier privé : accès réservé aux participants
  const fd = new FormData(); fd.append('contenu', 'voir pièce jointe'); fd.append('fichier', new Blob(['contenu du fichier'], { type: 'text/plain' }), 'résumé.txt');
  r = await mdiop.post(`/api/prive/${idAwa}/fichier`, fd, true);
  verifier('Envoi de fichier privé OK', r.status === 200);
  await attendre(300);
  const fichierMsg = evenement(sAwa, 'prive:nouveau').pop().args[0];
  verifier('Nom de fichier avec accents conservé', fichierMsg.fichier && fichierMsg.fichier.nom === 'résumé.txt', JSON.stringify(fichierMsg.fichier));
  verifier('Destinataire peut télécharger le fichier', (await afall.get(fichierMsg.fichier.url)).status === 200);
  verifier('Tiers (Cheikh) ne peut PAS télécharger le fichier (403)', (await cndiaye.get(fichierMsg.fichier.url)).status === 403);
  verifier('Admin ne peut PAS télécharger le fichier privé (403)', (await admin.get(fichierMsg.fichier.url)).status === 403);

  console.log('\n[5] Modification / suppression / pagination');
  const ack = (s, evt, d) => new Promise((res) => s.emit(evt, d, res));
  let rep = await ack(sAwa, 'prive:modifier', { id: idMessagePrive, contenu: 'piratage' });
  verifier('Awa ne peut pas modifier le message de Mamadou', rep.ok === false);
  rep = await ack(sMam, 'prive:modifier', { id: idMessagePrive, contenu: 'Message corrigé' });
  verifier('Mamadou peut modifier son propre message', rep.ok === true);
  rep = await ack(sMam, 'prive:supprimer', { id: idMessagePrive });
  verifier('Mamadou peut supprimer son message (suppression logique)', rep.ok === true);
  const apres = (await afall.get(`/api/prive/${idMam}/messages`, true)).corps.messages.find((m) => m.id === idMessagePrive);
  verifier('Le contenu d\'un message supprimé n\'est plus exposé', apres.supprime && apres.contenu === '');
  for (let i = 0; i < 55; i++) await ack(sMam, 'general:envoyer', { contenu: 'pagination ' + i });
  const p1 = (await mdiop.get('/api/general/messages', true)).corps;
  verifier('Historique général paginé : 50 messages + indicateur « encore »', p1.messages.length === 50 && p1.encore === true);
  const p2 = (await mdiop.get(`/api/general/messages?avant=${p1.messages[0].id}`, true)).corps;
  verifier('Page suivante : messages plus anciens, sans doublon', p2.messages.length > 0 && p2.messages.at(-1).id < p1.messages[0].id);
  rep = await ack(sMam, 'general:envoyer', { contenu: '   ' });
  verifier('Message vide refusé', rep.ok === false);

  console.log('\n[6] Déconnexion et désactivation');
  sMam2.disconnect(); await attendre(300);
  verifier('Multi-onglets : Mamadou reste « en ligne » tant qu\'un onglet est ouvert', !evenement(sAwa, 'presence:maj').some((e) => e.args[0].userId === idMam && e.args[0].enLigne === false));
  sMam.disconnect(); await attendre(500);
  const hors = evenement(sAwa, 'presence:maj').find((e) => e.args[0].userId === idMam && e.args[0].enLigne === false);
  verifier('Dernier onglet fermé : « hors ligne » + date de dernière connexion', !!hors && !!hors.args[0].derniereConnexion);

  const sCheikh2 = sCheikh; const idCheikh = (await afall.get('/api/utilisateurs', true)).corps.find((u) => u.prenom === 'Cheikh').id;
  r = await admin.post(`/admin/utilisateurs/${idCheikh}/desactiver`, {});
  await attendre(500);
  verifier('Compte désactivé : socket coupée immédiatement', sCheikh2.connected === false && evenement(sCheikh2, 'compte:desactive').length === 1);
  r = await cndiaye.get('/api/utilisateurs', true);
  verifier('Compte désactivé : API refusée immédiatement (401)', r.status === 401);
  r = await client().post('/connexion', { identifiant: 'cndiaye', mot_de_passe: 'Demo@2026' });
  verifier('Compte désactivé : reconnexion impossible', r.status === 401);
  await admin.post(`/admin/utilisateurs/${idCheikh}/reactiver`, {});
  r = await client().post('/connexion', { identifiant: 'cndiaye', mot_de_passe: 'Demo@2026' });
  verifier('Compte réactivé : reconnexion possible', r.status === 302);
  r = await admin.post('/admin/utilisateurs/1/desactiver', {});
  verifier('L\'administrateur ne peut pas se désactiver lui-même', r.status === 302);

  console.log('\n[7] Limitation des tentatives de connexion');
  let dernier = 0;
  for (let i = 0; i < 8; i++) dernier = (await client().post('/connexion', { identifiant: 'afall', mot_de_passe: 'faux' + i })).status;
  verifier('Après trop d\'échecs : blocage (429)', dernier === 429);

  sAwa.disconnect(); sCheikh.disconnect();
  console.log(`\nRésultat : ${ok} réussis, ${ko} échoués`);
  process.exit(ko ? 1 : 0);
})().catch((e) => { console.error('Erreur du test :', e); process.exit(2); });
