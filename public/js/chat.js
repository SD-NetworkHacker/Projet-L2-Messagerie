/* =====================================================================
   Client de messagerie : Socket.IO + manipulation du DOM.
   Aucune donnée utilisateur n'est insérée avec innerHTML (protection XSS) :
   on utilise toujours textContent / createElement.
   ===================================================================== */
(function () {
  'use strict';

  const racine = document.getElementById('app');
  const moi = JSON.parse(racine.dataset.moi);

  // ---------- État de l'application ----------
  const etat = {
    courant: { type: 'general', userId: null }, // conversation affichée
    utilisateurs: new Map(),                    // id -> utilisateur
    plusAncienId: null,                         // curseur de pagination
    encoreAnciens: false,
    chargement: false,
    nonLusGeneral: 0,
    saisieGeneral: new Map(),                   // id -> prénom (qui écrit dans le général)
    saisiePrive: false,
  };

  // ---------- Éléments du DOM ----------
  const $ = (id) => document.getElementById(id);
  const el = { messages: $('messages'), liste: $('liste-messages'), utilisateurs: $('liste-utilisateurs'),
    champ: $('champ-message'), titre: $('entete-titre'), sousTitre: $('entete-sous-titre'),
    avatar: $('entete-avatar'), saisie: $('saisie'), etatCx: $('etat-connexion'),
    badgeGeneral: $('badge-general'), btnGeneral: $('btn-general'), recherche: $('recherche'),
    chargementAnciens: $('chargement-anciens') };

  const EMOJIS = ['😀','😂','🤣','😊','😍','😘','😎','🤔','😢','😭','😡','👍','👎','👏','🙏','💪','🔥','🎉','❤️','💔','✅','❌','⚠️','⭐','👋','🤝','😴','🤯','😅','🙌','📎','📌','💡','🚀','📚','☕','🍕','⚽','🎵','🌍'];

  // ---------- Connexion Socket.IO ----------
  const socket = io(); // utilise automatiquement le cookie de session

  socket.on('connect', () => {
    el.etatCx.className = 'badge text-bg-success';
    el.etatCx.innerHTML = '<i class="bi bi-wifi me-1"></i>Connecté';
    chargerUtilisateurs();            // (re)synchronise la liste après une reconnexion
    if (etat.courant.type === 'prive') signalerLecture();
  });
  socket.on('disconnect', () => {
    el.etatCx.className = 'badge text-bg-secondary';
    el.etatCx.innerHTML = '<i class="bi bi-wifi-off me-1"></i>Hors connexion';
  });
  socket.on('connect_error', () => { window.location.href = '/connexion?desactive=1'; });
  socket.on('compte:desactive', () => { window.location.href = '/connexion?desactive=1'; });

  // ---------- Outils ----------
  function formaterHeure(iso) {
    return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  function formaterJour(iso) {
    const d = new Date(iso), auj = new Date();
    const hier = new Date(); hier.setDate(auj.getDate() - 1);
    if (d.toDateString() === auj.toDateString()) return "Aujourd'hui";
    if (d.toDateString() === hier.toDateString()) return 'Hier';
    return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  function formaterDerniereConnexion(iso) {
    if (!iso) return 'Jamais connecté';
    const d = new Date(iso), min = Math.floor((Date.now() - d) / 60000);
    if (min < 1) return 'Vu à l\'instant';
    if (min < 60) return `Vu il y a ${min} min`;
    if (d.toDateString() === new Date().toDateString()) return `Vu aujourd'hui à ${formaterHeure(iso)}`;
    return `Vu le ${d.toLocaleDateString('fr-FR')} à ${formaterHeure(iso)}`;
  }
  function creer(tag, classe, texte) {
    const n = document.createElement(tag);
    if (classe) n.className = classe;
    if (texte !== undefined) n.textContent = texte;
    return n;
  }
  function creerAvatar(photo, prenom, nom, classes) {
    if (photo) {
      const img = creer('img', 'avatar ' + (classes || ''));
      img.src = '/photos/' + encodeURIComponent(photo); img.alt = '';
      return img;
    }
    return creer('span', 'avatar avatar-initiales ' + (classes || ''), ((prenom || '?')[0] + (nom || '')[0]).toUpperCase());
  }
  function afficherToast(titre, texte) {
    const t = creer('div', 'toast align-items-center text-bg-dark border-0');
    t.setAttribute('role', 'alert');
    const corps = creer('div', 'd-flex');
    const contenu = creer('div', 'toast-body');
    contenu.append(creer('strong', '', titre), document.createElement('br'), creer('span', '', texte));
    const fermer = creer('button', 'btn-close btn-close-white me-2 m-auto');
    fermer.type = 'button'; fermer.setAttribute('data-bs-dismiss', 'toast');
    corps.append(contenu, fermer); t.append(corps);
    $('toasts').append(t);
    const toast = new bootstrap.Toast(t, { delay: 5000 });
    t.addEventListener('hidden.bs.toast', () => t.remove());
    toast.show();
  }
  function majTitreOnglet() {
    let total = etat.nonLusGeneral;
    etat.utilisateurs.forEach((u) => { total += u.nonLus; });
    document.title = (total > 0 ? `(${total}) ` : '') + 'Messagerie instantanée';
  }
  const procheDuBas = () => el.messages.scrollHeight - el.messages.scrollTop - el.messages.clientHeight < 120;
  const defilerEnBas = () => { el.messages.scrollTop = el.messages.scrollHeight; };

  // ---------- Rendu d'un message ----------
  function creerMessage(m) {
    // Notification automatique du système : style distinct
    if (m.type === 'systeme') {
      const n = creer('div', 'notif-systeme'); n.dataset.id = m.id; n.dataset.jour = new Date(m.date).toDateString();
      const s = creer('span'); s.append(creer('i', 'bi bi-bell-fill me-2'), document.createTextNode(m.contenu));
      n.append(s);
      return n;
    }
    const estMoi = m.auteur && m.auteur.id === moi.id;
    const ligne = creer('div', 'msg' + (estMoi ? ' moi' : ''));
    ligne.dataset.id = m.id; ligne.dataset.jour = new Date(m.date).toDateString();
    if (!estMoi && m.auteur) ligne.append(creerAvatar(m.auteur.photo, m.auteur.prenom, m.auteur.nom, 'avatar-sm'));

    const bulle = creer('div', 'bulle');
    if (m.portee === 'general' && !estMoi && m.auteur)
      bulle.append(creer('div', 'auteur', `${m.auteur.prenom} ${m.auteur.nom}`));

    if (m.supprime) {
      bulle.append(creer('div', 'supprime', '🚫 Ce message a été supprimé'));
    } else {
      if (m.fichier) {
        if (m.fichier.image) {
          const lien = creer('a'); lien.href = m.fichier.url; lien.target = '_blank'; lien.rel = 'noopener';
          const img = creer('img', 'joint'); img.src = m.fichier.url; img.alt = m.fichier.nom;
          img.addEventListener('load', () => { if (procheDuBas()) defilerEnBas(); });
          lien.append(img); bulle.append(lien);
        } else {
          const lien = creer('a', 'd-block'); lien.href = m.fichier.url;
          lien.append(creer('i', 'bi bi-paperclip me-1'), document.createTextNode(m.fichier.nom));
          bulle.append(lien);
        }
      }
      if (m.contenu) bulle.append(creer('div', 'texte', m.contenu));
    }

    const meta = creer('div', 'meta');
    // Date et heure d'envoi (le jour complet est dans l'info-bulle)
    meta.title = new Date(m.date).toLocaleString('fr-FR');
    meta.append(document.createTextNode((m.modifie && !m.supprime ? 'modifié · ' : '') + formaterHeure(m.date)));
    if (m.portee === 'prive' && estMoi && !m.supprime) {
      const coche = creer('i', 'bi ms-1 lu ' + (m.lu ? 'bi-check2-all oui' : 'bi-check2'));
      coche.title = m.lu ? 'Lu' : 'Envoyé';
      meta.append(coche);
    }
    bulle.append(meta);

    // Actions sur ses propres messages
    if (estMoi && !m.supprime) {
      const actions = creer('div', 'actions');
      const bModif = creer('button'); bModif.type = 'button'; bModif.title = 'Modifier';
      bModif.append(creer('i', 'bi bi-pencil'));
      bModif.addEventListener('click', () => modifierMessage(ligne, m));
      const bSuppr = creer('button'); bSuppr.type = 'button'; bSuppr.title = 'Supprimer';
      bSuppr.append(creer('i', 'bi bi-trash'));
      bSuppr.addEventListener('click', () => {
        if (window.confirm('Supprimer ce message ?'))
          socket.emit(m.portee + ':supprimer', { id: m.id }, (r) => r && !r.ok && afficherToast('Erreur', r.erreur || 'Action impossible.'));
      });
      actions.append(bModif, bSuppr); bulle.append(actions);
    }
    ligne.append(bulle);
    return ligne;
  }

  // Édition « sur place » : le texte devient un champ de saisie.
  function modifierMessage(ligne, m) {
    const zone = ligne.querySelector('.texte') || ligne.querySelector('.bulle');
    const champ = creer('input', 'form-control form-control-sm'); champ.value = m.contenu;
    zone.replaceWith(champ); champ.focus();
    const annuler = () => champ.replaceWith(zone);
    champ.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') return annuler();
      if (e.key !== 'Enter') return;
      const contenu = champ.value.trim();
      if (!contenu || contenu === m.contenu) return annuler();
      socket.emit(m.portee + ':modifier', { id: m.id, contenu }, (r) => {
        if (r && !r.ok) { afficherToast('Erreur', r.erreur || 'Modification impossible.'); annuler(); }
      });
    });
    champ.addEventListener('blur', () => setTimeout(() => champ.isConnected && annuler(), 150));
  }

  // Insère un séparateur de jour si le jour change.
  function dernierJour() {
    const n = el.liste.lastElementChild;
    return n ? n.dataset.jour : null;
  }
  function ajouterMessage(m) {
    const noeud = creerMessage(m);
    const jour = new Date(m.date).toDateString();
    if (dernierJour() !== jour) {
      const sep = creer('div', 'separateur-jour'); sep.dataset.jour = jour;
      sep.append(creer('span', '', formaterJour(m.date)));
      el.liste.append(sep);
    }
    el.liste.append(noeud);
  }
  function remplacerMessage(m) {
    const ancien = el.liste.querySelector(`[data-id="${m.id}"]`);
    if (ancien) ancien.replaceWith(creerMessage(m));
  }

  // ---------- Historique et pagination ----------
  function urlHistorique(avant) {
    const base = etat.courant.type === 'general' ? '/api/general/messages' : `/api/prive/${etat.courant.userId}/messages`;
    return base + (avant ? `?avant=${avant}` : '');
  }

  async function chargerHistorique() {
    el.liste.replaceChildren();
    etat.plusAncienId = null; etat.encoreAnciens = false;
    const conv = etat.courant;
    const rep = await fetch(urlHistorique());
    if (!rep.ok) return;
    const donnees = await rep.json();
    if (conv !== etat.courant) return; // l'utilisateur a changé de conversation entre-temps
    donnees.messages.forEach(ajouterMessage);
    etat.encoreAnciens = donnees.encore;
    etat.plusAncienId = donnees.messages.length ? donnees.messages[0].id : null;
    defilerEnBas();
  }

  // Charge les messages plus anciens quand on remonte tout en haut.
  async function chargerAnciens() {
    if (etat.chargement || !etat.encoreAnciens || !etat.plusAncienId) return;
    etat.chargement = true; el.chargementAnciens.classList.remove('d-none');
    const conv = etat.courant;
    try {
      const rep = await fetch(urlHistorique(etat.plusAncienId));
      const donnees = await rep.json();
      if (conv !== etat.courant || !donnees.messages.length) return;
      const hauteurAvant = el.messages.scrollHeight;
      const frag = document.createDocumentFragment();
      let jourPrecedent = null;
      donnees.messages.forEach((m) => {
        const jour = new Date(m.date).toDateString();
        if (jour !== jourPrecedent) {
          const sep = creer('div', 'separateur-jour'); sep.dataset.jour = jour;
          sep.append(creer('span', '', formaterJour(m.date))); frag.append(sep); jourPrecedent = jour;
        }
        frag.append(creerMessage(m));
      });
      // Évite un doublon de séparateur de jour au raccord avec les messages déjà affichés.
      const premier = el.liste.firstElementChild;
      if (premier && premier.classList.contains('separateur-jour') && premier.dataset.jour === jourPrecedent) premier.remove();
      el.liste.prepend(frag);
      etat.encoreAnciens = donnees.encore;
      etat.plusAncienId = donnees.messages[0].id;
      el.messages.scrollTop = el.messages.scrollHeight - hauteurAvant; // garde la position de lecture
    } finally { etat.chargement = false; el.chargementAnciens.classList.add('d-none'); }
  }
  el.messages.addEventListener('scroll', () => { if (el.messages.scrollTop < 40) chargerAnciens(); });

  // ---------- Liste des utilisateurs (messages privés) ----------
  async function chargerUtilisateurs() {
    const rep = await fetch('/api/utilisateurs');
    if (!rep.ok) return;
    const liste = await rep.json();
    etat.utilisateurs = new Map(liste.map((u) => [u.id, u]));
    if (etat.courant.type === 'prive' && !etat.utilisateurs.has(etat.courant.userId)) ouvrirGeneral();
    rendreUtilisateurs();
    majEntete();
  }

  function rendreUtilisateurs() {
    const filtre = el.recherche.value.trim().toLowerCase();
    const liste = [...etat.utilisateurs.values()]
      .filter((u) => `${u.prenom} ${u.nom}`.toLowerCase().includes(filtre))
      .sort((a, b) => (b.nonLus > 0) - (a.nonLus > 0) || b.enLigne - a.enLigne || a.prenom.localeCompare(b.prenom, 'fr'));
    el.utilisateurs.replaceChildren();
    if (!liste.length) el.utilisateurs.append(creer('div', 'text-muted small px-3 py-2', 'Aucun membre.'));
    liste.forEach((u) => {
      const b = creer('button', 'conv-item' + (etat.courant.type === 'prive' && etat.courant.userId === u.id ? ' active' : ''));
      b.type = 'button';
      const pastille = creer('span', 'pastille' + (u.enLigne ? ' en-ligne' : ''));
      pastille.append(creerAvatar(u.photo, u.prenom, u.nom));
      const texte = creer('span', 'flex-grow-1 text-start');
      texte.append(creer('span', 'd-block nom', `${u.prenom} ${u.nom}`),
        creer('span', 'd-block small ' + (u.enLigne ? 'text-success' : 'text-muted'),
          u.enLigne ? 'En ligne' : formaterDerniereConnexion(u.derniereConnexion)));
      b.append(pastille, texte);
      if (u.nonLus > 0) b.append(creer('span', 'badge rounded-pill text-bg-danger', String(u.nonLus)));
      b.addEventListener('click', () => ouvrirPrive(u.id));
      el.utilisateurs.append(b);
    });
    majTitreOnglet();
  }
  el.recherche.addEventListener('input', rendreUtilisateurs);

  function majEntete() {
    el.avatar.replaceChildren();
    if (etat.courant.type === 'general') {
      el.avatar.className = 'avatar avatar-general'; el.avatar.append(creer('i', 'bi bi-people-fill'));
      el.titre.textContent = 'Discussion générale';
      el.sousTitre.textContent = 'Visible par tous les membres';
      el.sousTitre.className = 'small text-muted';
    } else {
      const u = etat.utilisateurs.get(etat.courant.userId);
      if (!u) return;
      el.avatar.className = ''; el.avatar.append(creerAvatar(u.photo, u.prenom, u.nom));
      el.titre.textContent = `${u.prenom} ${u.nom}`;
      el.sousTitre.textContent = u.enLigne ? 'En ligne' : formaterDerniereConnexion(u.derniereConnexion);
      el.sousTitre.className = 'small ' + (u.enLigne ? 'text-success' : 'text-muted');
    }
  }

  // ---------- Navigation entre les conversations ----------
  function afficherSaisie() {
    if (etat.courant.type === 'general') {
      const noms = [...etat.saisieGeneral.values()];
      el.saisie.textContent = !noms.length ? '' : noms.length === 1
        ? `${noms[0]} est en train d'écrire…` : `${noms.join(', ')} sont en train d'écrire…`;
    } else {
      el.saisie.textContent = etat.saisiePrive ? 'En train d\'écrire…' : '';
    }
  }

  async function ouvrirGeneral() {
    etat.courant = { type: 'general', userId: null };
    etat.nonLusGeneral = 0; el.badgeGeneral.classList.add('d-none');
    el.btnGeneral.classList.add('active');
    afficherSaisie(); majEntete(); rendreUtilisateurs(); majTitreOnglet();
    await chargerHistorique();
    el.champ.focus();
  }

  async function ouvrirPrive(userId) {
    etat.courant = { type: 'prive', userId };
    etat.saisiePrive = false;
    el.btnGeneral.classList.remove('active');
    afficherSaisie(); majEntete();
    await chargerHistorique();
    signalerLecture();
    rendreUtilisateurs();
    el.champ.focus();
  }
  el.btnGeneral.addEventListener('click', ouvrirGeneral);

  // Accusé de lecture : on prévient le serveur qu'on a vu la conversation courante.
  function signalerLecture() {
    if (etat.courant.type !== 'prive' || !document.hasFocus()) return;
    const u = etat.utilisateurs.get(etat.courant.userId);
    if (u && u.nonLus > 0) { u.nonLus = 0; rendreUtilisateurs(); }
    socket.emit('prive:lu', { avecId: etat.courant.userId });
  }
  window.addEventListener('focus', signalerLecture);

  // ---------- Envoi de messages ----------
  function envoyerTexte() {
    const contenu = el.champ.value.trim();
    if (!contenu) return;
    const evenement = etat.courant.type === 'general' ? 'general:envoyer' : 'prive:envoyer';
    const charge = etat.courant.type === 'general' ? { contenu } : { contenu, destinataireId: etat.courant.userId };
    socket.emit(evenement, charge, (r) => { if (r && !r.ok) afficherToast('Envoi impossible', r.erreur || 'Erreur.'); });
    el.champ.value = ''; ajusterHauteur(); signalerSaisie(false);
  }
  $('btn-envoyer').addEventListener('click', envoyerTexte);
  el.champ.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); envoyerTexte(); }
  });
  function ajusterHauteur() { el.champ.style.height = 'auto'; el.champ.style.height = Math.min(el.champ.scrollHeight, 140) + 'px'; }

  // Fichiers joints : envoyés en HTTP (multipart), puis diffusés par le serveur via Socket.IO.
  $('btn-fichier').addEventListener('click', () => $('champ-fichier').click());
  $('champ-fichier').addEventListener('change', async (e) => {
    const fichier = e.target.files[0];
    e.target.value = '';
    if (!fichier) return;
    if (fichier.size > 10 * 1024 * 1024) return afficherToast('Fichier trop volumineux', 'La taille maximale est de 10 Mo.');
    const form = new FormData();
    form.append('contenu', el.champ.value.trim());
    form.append('fichier', fichier);
    const url = etat.courant.type === 'general' ? '/api/general/fichier' : `/api/prive/${etat.courant.userId}/fichier`;
    const rep = await fetch(url, { method: 'POST', body: form });
    if (rep.ok) { el.champ.value = ''; ajusterHauteur(); }
    else afficherToast('Envoi impossible', ((await rep.json().catch(() => ({}))).erreur) || 'Le fichier n\'a pas pu être envoyé.');
  });

  // Emojis
  const panneau = $('panneau-emoji');
  EMOJIS.forEach((emoji) => {
    const b = creer('button', '', emoji); b.type = 'button';
    b.addEventListener('click', () => { el.champ.value += emoji; el.champ.focus(); });
    panneau.append(b);
  });

  // Indicateur « en train d'écrire » (limité à un envoi toutes les 2 s)
  let dernierEnvoiSaisie = 0, minuteurSaisie = null;
  function signalerSaisie(enCours) {
    const charge = etat.courant.type === 'general'
      ? { enCours } : { enCours, destinataireId: etat.courant.userId };
    socket.emit(etat.courant.type === 'general' ? 'general:saisie' : 'prive:saisie', charge);
    clearTimeout(minuteurSaisie);
    if (enCours) minuteurSaisie = setTimeout(() => signalerSaisie(false), 2500);
  }
  el.champ.addEventListener('input', () => {
    ajusterHauteur();
    if (Date.now() - dernierEnvoiSaisie > 2000) { dernierEnvoiSaisie = Date.now(); signalerSaisie(true); }
    else { clearTimeout(minuteurSaisie); minuteurSaisie = setTimeout(() => signalerSaisie(false), 2500); }
  });

  // ---------- Événements reçus du serveur ----------
  socket.on('general:nouveau', (m) => {
    if (etat.courant.type === 'general') {
      const bas = procheDuBas() || (m.auteur && m.auteur.id === moi.id);
      ajouterMessage(m); if (bas) defilerEnBas();
    } else if (!(m.auteur && m.auteur.id === moi.id)) {
      etat.nonLusGeneral += 1;
      el.badgeGeneral.textContent = etat.nonLusGeneral; el.badgeGeneral.classList.remove('d-none');
      majTitreOnglet();
    }
    if (m.auteur) { etat.saisieGeneral.delete(m.auteur.id); if (etat.courant.type === 'general') afficherSaisie(); }
  });
  socket.on('general:modifie', (m) => { if (etat.courant.type === 'general') remplacerMessage(m); });
  socket.on('general:supprime', (m) => { if (etat.courant.type === 'general') remplacerMessage(m); });

  socket.on('prive:nouveau', (m) => {
    const entrant = m.auteur.id !== moi.id;
    const autreId = entrant ? m.auteur.id : m.destinataireId;
    if (etat.courant.type === 'prive' && etat.courant.userId === autreId) {
      const bas = procheDuBas() || !entrant;
      ajouterMessage(m); if (bas) defilerEnBas();
      if (entrant) { etat.saisiePrive = false; afficherSaisie(); signalerLecture(); }
      if (entrant && !document.hasFocus()) { /* le badge sera posé ci-dessous */ }
    }
    if (entrant && !(etat.courant.type === 'prive' && etat.courant.userId === autreId && document.hasFocus())) {
      const u = etat.utilisateurs.get(autreId);
      if (u) {
        u.nonLus += 1; rendreUtilisateurs();
        afficherToast(`${u.prenom} ${u.nom}`, m.contenu || (m.fichier ? '📎 ' + m.fichier.nom : 'Nouveau message'));
      }
    }
  });
  socket.on('prive:modifie', (m) => { if (etat.courant.type === 'prive') remplacerMessage(m); });
  socket.on('prive:supprime', (m) => { if (etat.courant.type === 'prive') remplacerMessage(m); });

  // L'interlocuteur a lu mes messages : coches doubles bleues.
  socket.on('prive:lu', ({ parId }) => {
    if (etat.courant.type !== 'prive' || etat.courant.userId !== parId) return;
    el.liste.querySelectorAll('.msg.moi .lu:not(.oui)').forEach((c) => {
      c.className = 'bi ms-1 lu oui bi-check2-all'; c.title = 'Lu';
    });
  });
  // Lu depuis un autre de mes onglets : on efface le badge ici aussi.
  socket.on('prive:lu-moi', ({ avecId }) => {
    const u = etat.utilisateurs.get(avecId);
    if (u && u.nonLus) { u.nonLus = 0; rendreUtilisateurs(); }
  });

  socket.on('general:saisie', ({ userId, prenom, enCours }) => {
    if (enCours) etat.saisieGeneral.set(userId, prenom); else etat.saisieGeneral.delete(userId);
    afficherSaisie();
    if (enCours) setTimeout(() => { etat.saisieGeneral.delete(userId); afficherSaisie(); }, 4000);
  });
  socket.on('prive:saisie', ({ userId, enCours }) => {
    if (etat.courant.type !== 'prive' || etat.courant.userId !== userId) return;
    etat.saisiePrive = enCours; afficherSaisie();
    if (enCours) setTimeout(() => { etat.saisiePrive = false; afficherSaisie(); }, 4000);
  });

  // Présence : un utilisateur se connecte ou se déconnecte.
  socket.on('presence:maj', ({ userId, enLigne, derniereConnexion }) => {
    const u = etat.utilisateurs.get(userId);
    if (!u) return;
    u.enLigne = enLigne;
    if (derniereConnexion) u.derniereConnexion = derniereConnexion;
    rendreUtilisateurs(); majEntete();
  });
  // L'admin a ajouté, modifié ou désactivé un compte : on recharge la liste.
  socket.on('utilisateurs:maj', chargerUtilisateurs);

  // ---------- Démarrage ----------
  ouvrirGeneral();
})();
