'use strict';
// Bibliothèque : recherche Open Library (sans clé) et fiches de lecture.
const LECTURES = { a_lire: 'À lire', en_cours: 'En cours', termine: 'Terminé', abandonne: 'Abandonné' };
const couverture = (l) => l.couverture ? h('img', { src: `https://covers.openlibrary.org/b/id/${l.couverture}-M.jpg`, alt: `Couverture de ${l.titre}`, loading: 'lazy' }) : h('div', { className: 'sans-affiche' }, l.titre);

async function openLibrary(chemin, params = {}) {
  const url = new URL(`https://openlibrary.org/${chemin}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(`Open Library indisponible (${reponse.status})`);
  return reponse.json();
}
async function chercherLivres(type, saisie) {
  const cle = { tout: 'q', titre: 'title', auteur: 'author', isbn: 'isbn' }[type];
  const { docs } = await openLibrary('search.json', {
    [cle]: type === 'isbn' ? saisie.replace(/[^0-9Xx]/g, '') : saisie, lang: 'fr', limit: 10,
    fields: 'key,title,author_name,first_publish_year,cover_i,subject,editions,editions.title,editions.cover_i'
  });
  return docs.map((d) => {
    const edition = d.editions?.docs?.[0]; // édition française quand elle existe
    return {
      ol_key: d.key,
      titre: edition?.title || d.title,
      auteur: (d.author_name || []).join(', '),
      annee: String(d.first_publish_year || ''),
      categories: (d.subject || []).slice(0, 4).join(', '),
      couverture: edition?.cover_i || d.cover_i || null
    };
  });
}
async function ajouterLivre(livre) {
  const existant = livre.ol_key && await ok(db.from('books').select('id').eq('ol_key', livre.ol_key).maybeSingle());
  if (existant) return existant.id;
  let resume = '';
  if (livre.ol_key) {
    try {
      const d = (await openLibrary(`${livre.ol_key.slice(1)}.json`)).description;
      resume = (typeof d === 'string' ? d : d?.value) || '';
    } catch {} // le résumé est facultatif
  }
  const ajoute = await ok(db.from('books').insert({ ...livre, resume }).select().single());
  return ajoute.id;
}

// Les livres terminés, rangés sur une étagère.
function etagere(lus) {
  const tries = [...lus].sort((a, b) => (a.fin || '').localeCompare(b.fin || ''));
  return h('section', {}, h('h2', {}, 'Mon étagère'), h('div', { className: 'etagere' }, tries.map((l, i) =>
    h('a', { className: `dos ${['rose', 'lavande', 'ciel', 'sauge', 'vanille', 'peche'][i % 6]}`, href: `#livres/${l.id}`,
      style: `height:${150 + (l.titre.length % 4) * 14}px`, title: `${l.titre} ${l.auteur}`.trim() }, h('span', {}, l.titre)))));
}

async function livres(numero, id) {
  if (id) return ficheLivre(numero, id);
  const liste = await ok(db.from('books').select('*').order('created_at', { ascending: false }));
  if (numero !== rendu) return;
  const lus = liste.filter((l) => l.statut === 'termine' && l.fin?.startsWith('2027')).length;
  const ouvrir = async (livre) => {
    try { location.hash = `livres/${await ajouterLivre(livre)}`; }
    catch (e) { toast(`Non enregistré : ${e.message}`); }
  };

  const type = h('select', { 'aria-label': 'Chercher par' }, [['tout', 'Titre ou auteur'], ['titre', 'Titre'], ['auteur', 'Auteur'], ['isbn', 'ISBN']].map(([v, t]) => h('option', { value: v }, t)));
  const saisie = h('input', { type: 'search', required: true, 'aria-label': 'Recherche', placeholder: 'Titre, auteur ou ISBN' });
  const message = h('p', { role: 'status' });
  const resultats = h('div', { className: 'photos' });
  const aLire = liste.filter((l) => l.statut === 'a_lire');

  montrer(
    h('h1', {}, 'Ma bibliothèque'),
    h('p', { className: 'manuscrit' }, `${lus} livre${lus > 1 ? 's' : ''} lu${lus > 1 ? 's' : ''} en 2027 sur 12`),
    h('form', { className: 'carte sauge', onsubmit: async (ev) => {
      ev.preventDefault();
      message.textContent = 'Recherche…';
      resultats.replaceChildren();
      try {
        const trouves = await chercherLivres(type.value, saisie.value);
        message.textContent = trouves.length ? 'Touche un livre pour l’ajouter à « À lire ».' : 'Aucun livre trouvé.';
        resultats.replaceChildren(...trouves.map((l) => h('button', { type: 'button', className: 'polaroid resultat', onclick: () => ouvrir(l) }, couverture(l), h('span', {}, `${l.titre} · ${l.auteur}`))));
      } catch (e) { message.textContent = `Impossible : ${e.message}`; }
    } }, h('h2', {}, 'Ajouter un livre'), type, saisie, h('button', { className: 'plein' }, 'Chercher'),
      h('button', { type: 'button', onclick: () => { const titre = prompt('Titre du livre ?')?.trim(); if (titre) ouvrir({ titre }); } }, 'Ajouter à la main')),
    message, resultats,
    aLire.length ? h('button', { type: 'button', className: 'plein', onclick: () => { location.hash = `livres/${aLire[Math.floor(Math.random() * aLire.length)].id}`; } }, 'Choisis ma prochaine lecture') : null,
    Object.entries(LECTURES).map(([s, nom]) => {
      const groupe = liste.filter((l) => l.statut === s);
      if (s === 'termine' && groupe.length) return etagere(groupe);
      return groupe.length ? h('section', {}, h('h2', {}, nom), h('div', { className: 'photos' }, groupe.map((l) =>
        h('a', { className: 'polaroid', href: `#livres/${l.id}` }, couverture(l), h('span', {}, l.note ? `${l.titre} ${'★'.repeat(l.note)}` : l.titre))))) : null;
    })
  );
}

async function ficheLivre(numero, id) {
  const l = await ok(db.from('books').select('*').eq('id', id).single());
  if (numero !== rendu) return;
  let modifie = false;
  const marquer = () => { modifie = true; };
  const debut = h('input', { type: 'date', value: l.debut || '', onchange: marquer });
  const fin = h('input', { type: 'date', value: l.fin || '', onchange: marquer });
  const statut = h('select', { onchange: () => {
    marquer();
    if (statut.value === 'en_cours' && !debut.value) debut.value = iso(new Date());
    if (statut.value === 'termine' && !fin.value) fin.value = iso(new Date());
  } }, Object.entries(LECTURES).map(([v, t]) => h('option', { value: v }, t)));
  statut.value = l.statut;
  const note = h('select', { onchange: marquer }, h('option', { value: '' }, 'Pas de note'), [1, 2, 3, 4, 5].map((n) => h('option', { value: String(n) }, '★'.repeat(n) + '☆'.repeat(5 - n))));
  note.value = l.note ? String(l.note) : '';
  const textes = [['commentaire', 'Mon commentaire'], ['critique', 'Ma critique'], ['citations', 'Citations favorites']]
    .map(([champ, nom]) => [champ, nom, h('textarea', { value: l[champ], oninput: marquer })]);
  const sauver = async () => {
    if (!modifie) return;
    modifie = false;
    try {
      await ok(db.from('books').update({ statut: statut.value, debut: debut.value || null, fin: fin.value || null, note: Number(note.value) || null, ...Object.fromEntries(textes.map(([c, , el]) => [c, el.value])) }).eq('id', id));
      toast('Enregistré');
    } catch (e) { modifie = true; toast(`Non enregistré : ${e.message}`); }
  };
  enAttente = sauver;
  const mesPhotos = await galerie('book_id', id, () => fin.value || aujourdhui(), l.titre, sauver);
  if (numero !== rendu) return;
  montrer(h('a', { className: 'bouton', href: '#livres' }, '← Ma bibliothèque'), h('h1', {}, l.titre),
    l.couverture ? h('div', { className: 'grande-affiche' }, couverture(l)) : null,
    h('p', {}, [l.auteur, l.annee, l.categories].filter(Boolean).join(' · ')), l.resume ? h('p', {}, l.resume) : null,
    h('section', { className: 'carte' }, h('label', {}, 'Statut', statut), h('label', {}, 'Commencé le', debut), h('label', {}, 'Terminé le', fin), h('label', {}, 'Ma note', note),
      textes.map(([, nom, el]) => h('label', {}, nom, el)),
      h('button', { type: 'button', className: 'plein', onclick: () => { modifie = true; sauver(); } }, 'Enregistrer')),
    mesPhotos,
    h('button', { type: 'button', onclick: async () => {
      if (!confirm(`Supprimer « ${l.titre} » ?`)) return;
      try { await ok(db.from('books').delete().eq('id', id)); modifie = false; location.hash = 'livres'; }
      catch (e) { toast(`Action impossible : ${e.message}`); }
    } }, 'Supprimer ce livre'));
}
