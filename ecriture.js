'use strict';
// Espace d'écriture : textes libres, classés, avec sauvegarde automatique.
const CATEGORIES = ['Pensée', 'Poème', 'Histoire', 'Dialogue', 'Réflexion', 'Souvenir', 'Texte libre'];
const SUJETS = [
  'Une odeur qui te ramène en enfance.', 'Écris une lettre à la personne que tu seras en décembre.', 'Un endroit où tu te sens bien.',
  'Deux inconnus attendent le même train en retard.', 'La chanson qui raconte ta semaine.', 'Un petit détail d’aujourd’hui que tu veux garder.',
  'Une porte apparaît dans ta chambre. Où mène-t-elle ?', 'Trois choses que tu aimerais apprendre cette année.', 'Un poème avec les mots : pluie, ticket, violet.',
  'Une conversation que tu aurais aimé avoir.', 'Le dernier jour d’un été.', 'Ce que ton objet préféré dirait de toi.',
  'Une ville inventée où il fait toujours nuit.', 'Un conseil que tu as fini par comprendre.', 'Commence par : « Personne n’avait remarqué que… »'
];
const dateCourte = (s) => dateDe(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

async function ecrire(numero, id) {
  if (id) return editeur(numero, id);
  const textes = await ok(db.from('writings').select('*').order('jour', { ascending: false }).order('updated_at', { ascending: false }));
  if (numero !== rendu) return;
  const jours = new Set(textes.filter((t) => t.contenu.trim()).map((t) => t.jour)).size;
  const nouveau = async (titre = '') => {
    try {
      const t = await ok(db.from('writings').insert({ titre, jour: iso(new Date()) }).select().single());
      location.hash = `ecrire/${t.id}`;
    } catch (e) { toast(`Non créé : ${e.message}`); }
  };

  const recherche = h('input', { type: 'search', 'aria-label': 'Chercher dans mes textes', placeholder: 'Chercher dans mes textes', oninput: () => lister() });
  const categorie = h('select', { 'aria-label': 'Catégorie', onchange: () => lister() }, h('option', { value: '' }, 'Toutes les catégories'), CATEGORIES.map((c) => h('option', { value: c }, c)));
  const archives = h('input', { type: 'checkbox', onchange: () => lister() });
  const liste = h('div', { className: 'textes' });
  const lister = () => {
    const mot = recherche.value.trim().toLowerCase();
    const trouves = textes.filter((t) => t.archive === archives.checked && (!categorie.value || t.categorie === categorie.value)
      && `${t.titre} ${t.contenu}`.toLowerCase().includes(mot));
    liste.replaceChildren(...(trouves.length ? trouves.map((t) => h('a', { className: 'carte rose', href: `#ecrire/${t.id}` },
      h('h2', {}, t.titre || 'Sans titre'), h('span', {}, `${t.categorie} · ${dateCourte(t.jour)}`), h('p', {}, t.contenu.slice(0, 90))))
      : [h('p', {}, 'Aucun texte ici pour le moment.')]));
  };

  const sujet = h('p', { className: 'manuscrit' });
  const tirer = () => {
    let s = sujet.textContent;
    while (s === sujet.textContent) s = SUJETS[Math.floor(Math.random() * SUJETS.length)];
    sujet.textContent = s;
  };
  tirer();
  lister();
  montrer(
    h('h1', {}, 'Mes écrits'),
    h('p', {}, `${jours} jour${jours > 1 ? 's' : ''} avec au moins un texte`),
    h('button', { type: 'button', className: 'plein', onclick: () => nouveau() }, 'Nouveau texte'),
    h('section', { className: 'carte vanille scotch' }, h('h2', {}, 'Besoin d’une idée ?'), sujet,
      h('div', { className: 'ligne' }, h('button', { type: 'button', className: 'grand', onclick: tirer }, 'Autre sujet'),
        h('button', { type: 'button', className: 'grand', onclick: () => nouveau(sujet.textContent) }, 'Écrire dessus'))),
    recherche, categorie, h('label', { className: 'objectif' }, archives, 'Voir les archives'), liste
  );
}

async function editeur(numero, id) {
  const t = await ok(db.from('writings').select('*').eq('id', id).single());
  if (numero !== rendu) return;
  const cle = `texte-${user.id}-${id}`;
  let brouillon = null;
  try { brouillon = JSON.parse(localStorage.getItem(cle)); } catch {}
  const valeurs = { titre: t.titre, categorie: t.categorie, contenu: t.contenu, jour: t.jour, archive: t.archive, ...brouillon };
  const etat = h('p', { role: 'status' }, 'Enregistré');
  let modifie = false;
  let minuteur = null;
  let file = Promise.resolve();
  const sauver = () => {
    clearTimeout(minuteur);
    if (!modifie) return file;
    modifie = false;
    const copie = { ...valeurs, updated_at: new Date().toISOString() };
    file = file.then(async () => {
      try {
        await ok(db.from('writings').update(copie).eq('id', id));
        if (!modifie) { try { localStorage.removeItem(cle); } catch {} etat.textContent = 'Enregistré'; }
      } catch (e) { modifie = true; etat.textContent = `Non enregistré (${e.message}). Ton texte est gardé sur cet appareil.`; }
    });
    return file;
  };
  const changer = (champ, v) => {
    valeurs[champ] = v;
    modifie = true;
    etat.textContent = 'Modification en cours…';
    try { localStorage.setItem(cle, JSON.stringify(valeurs)); } catch {}
    clearTimeout(minuteur);
    minuteur = setTimeout(sauver, 1500);
  };
  enAttente = sauver;

  const categorie = h('select', { onchange: (ev) => changer('categorie', ev.target.value) }, CATEGORIES.map((c) => h('option', { value: c }, c)));
  categorie.value = valeurs.categorie;
  montrer(
    h('a', { className: 'bouton', href: '#ecrire' }, '← Mes écrits'),
    h('label', {}, 'Titre', h('input', { type: 'text', value: valeurs.titre, oninput: (ev) => changer('titre', ev.target.value) })),
    h('label', {}, 'Catégorie', categorie),
    h('label', {}, 'Date', h('input', { type: 'date', value: valeurs.jour, onchange: (ev) => ev.target.value && changer('jour', ev.target.value) })),
    h('label', {}, 'Mon texte', h('textarea', { className: 'long', value: valeurs.contenu, oninput: (ev) => changer('contenu', ev.target.value) })),
    etat,
    h('button', { type: 'button', onclick: async () => { changer('archive', !valeurs.archive); await sauver(); if (!modifie) location.hash = 'ecrire'; } }, valeurs.archive ? 'Sortir des archives' : 'Archiver'),
    h('button', { type: 'button', onclick: async () => {
      if (!confirm('Supprimer ce texte définitivement ?')) return;
      try {
        clearTimeout(minuteur); modifie = false; await file;
        await ok(db.from('writings').delete().eq('id', id));
        try { localStorage.removeItem(cle); } catch {}
        location.hash = 'ecrire';
      } catch (e) { toast(`Action impossible : ${e.message}`); }
    } }, 'Supprimer')
  );
  if (brouillon) { modifie = true; sauver(); }
}
