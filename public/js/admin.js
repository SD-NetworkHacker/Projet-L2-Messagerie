// Espace admin : demande de confirmation avant les actions sensibles
// (la CSP interdit les attributs onclick="", on attache donc l'écouteur ici).
document.querySelectorAll('[data-confirmer]').forEach((bouton) => {
  bouton.addEventListener('click', (e) => {
    if (!window.confirm(bouton.dataset.confirmer)) e.preventDefault();
  });
});
