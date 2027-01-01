'use strict';
// Films : recherche TMDB, tirage au sort et fiches personnelles.
const STATUTS = { a_voir: 'À voir', commence: 'Commencé', termine: 'Terminé' };
const affiche = (chemin, titre) => chemin ? h('img', { src: `https://image.tmdb.org/t/p/w342${chemin}`, alt: `Affiche de ${titre}`, loading: 'lazy' }) : h('div', { className: 'sans-affiche' }, titre);

async function cleTmdb() {
  const r = await ok(db.from('settings').select('tmdb_key').maybeSingle());
  return r?.tmdb_key || '';
}
async function tmdb(chemin, params = {}) {
  const cle = await cleTmdb();
  if (!cle) throw new Error('ajoute d’abord ta clé TMDB dans Réglages');
  const url = new URL(`https://api.themoviedb.org/3/${chemin}`);
  Object.entries({ language: 'fr-FR', ...params }).forEach(([k, v]) => v !== '' && url.searchParams.set(k, v));
  const options = {};
  // Le « jeton de lecture » est long et va dans l'en-tête ; la « clé API » courte va dans l'adresse.
  if (cle.length > 40) options.headers = { Authorization: `Bearer ${cle}` };
  else url.searchParams.set('api_key', cle);
  const reponse = await fetch(url, options);
  if (!reponse.ok) throw new Error(reponse.status === 401 ? 'clé TMDB refusée' : `TMDB indisponible (${reponse.status})`);
  return reponse.json();
}
async function detailsFilm(id) {
  const f = await tmdb(`movie/${id}`, { append_to_response: 'credits' });
  return {
    tmdb_id: f.id,
    titre: f.title,
    annee: (f.release_date || '').slice(0, 4),
    realisateur: f.credits.crew.filter((p) => p.job === 'Director').map((p) => p.name).join(', '),
    pays: f.production_countries.map((p) => p.name).join(', '),
    genres: f.genres.map((g) => g.name).join(', '),
    duree: f.runtime || null,
    resume: f.overview || '',
    affiche: f.poster_path
  };
}
const infos = (f) => h('p', {}, [f.annee, f.realisateur, f.pays, f.genres, f.duree && `${f.duree} min`].filter(Boolean).join(' · '));
const vignette = (lien, f, legende) => h('a', { className: 'polaroid', href: lien }, affiche(f.affiche, f.titre), h('span', {}, legende));

// Les films terminés, présentés comme une collection de billets.
function billets(vus) {
  const tries = [...vus].sort((a, b) => (a.vu_le || '').localeCompare(b.vu_le || ''));
  return h('section', {}, h('h2', {}, 'Mes billets de cinéma'), h('div', { className: 'textes' }, tries.map((f, i) =>
    h('a', { className: `billet ${['rose', 'vanille', 'ciel', 'peche'][i % 4]}`, href: `#films/${f.id}` },
      h('span', { className: 'billet-numero' }, `N° ${String(i + 1).padStart(2, '0')}`),
      h('span', { className: 'billet-corps' }, h('strong', {}, f.titre),
        h('span', {}, f.vu_le ? `Séance du ${dateCourte(f.vu_le)}` : 'Date non notée'),
        f.note ? h('span', {}, '★'.repeat(f.note) + '☆'.repeat(5 - f.note)) : null))).reverse()));
}

async function films(numero, parametre, id) {
  if (parametre === 'apercu') return apercuFilm(numero, Number(id));
  if (parametre) return ficheFilm(numero, parametre);
  const liste = await ok(db.from('films').select('*').order('created_at', { ascending: false }));
  if (numero !== rendu) return;
  const vus = liste.filter((f) => f.statut === 'termine' && f.vu_le?.startsWith('2027')).length;

  const resultats = h('div', { className: 'photos' });
  const message = h('p', { role: 'status' });
  const chercher = async (travail) => {
    message.textContent = 'Recherche…';
    resultats.replaceChildren();
    try {
      const trouves = await travail();
      message.textContent = trouves.length ? '' : 'Aucun film trouvé.';
      resultats.replaceChildren(...trouves.map((f) => vignette(`#films/apercu/${f.id}`, { titre: f.title, affiche: f.poster_path }, `${f.title} ${(f.release_date || '').slice(0, 4)}`)));
    } catch (e) { message.textContent = `Impossible : ${e.message}`; }
  };

  const titre = h('input', { type: 'search', required: true, placeholder: 'Titre du film' });
  const genre = h('select', {}, h('option', { value: '' }, 'Tous'));
  cleTmdb().then((cle) => cle && tmdb('genre/movie/list').then((r) => genre.append(...r.genres.map((g) => h('option', { value: String(g.id) }, g.name))))).catch(() => {});
  const choix = (options) => h('select', {}, options.map(([v, t]) => h('option', { value: v }, t)));
  const decennie = choix([['', 'Toutes'], ...Array.from({ length: 11 }, (_, i) => [String(1920 + i * 10), `Années ${1920 + i * 10}`])]);
  const pays = choix([['', 'Tous'], ['FR', 'France'], ['US', 'États-Unis'], ['GB', 'Royaume-Uni'], ['KR', 'Corée du Sud'], ['JP', 'Japon'], ['CN', 'Chine'], ['IN', 'Inde'], ['IT', 'Italie'], ['ES', 'Espagne'], ['DE', 'Allemagne'], ['MX', 'Mexique'], ['BR', 'Brésil']]);
  const duree = choix([['', 'Toutes'], ['court', 'Moins de 1 h 30'], ['moyen', '1 h 30 à 2 h'], ['long', 'Plus de 2 h']]);
  const inedits = h('input', { type: 'checkbox', checked: true });

  const surprise = (filtres) => chercher(async () => {
    const d = filtres && decennie.value ? Number(decennie.value) : null;
    const bornes = { court: ['', 89], moyen: [90, 120], long: [121, ''] }[filtres ? duree.value : ''] || ['', ''];
    const params = {
      include_adult: false, sort_by: 'popularity.desc', 'vote_count.gte': 50,
      with_genres: filtres ? genre.value : '', with_origin_country: filtres ? pays.value : '',
      'primary_release_date.gte': d ? `${d}-01-01` : '', 'primary_release_date.lte': d ? `${d + 9}-12-31` : iso(new Date()),
      'with_runtime.gte': bornes[0], 'with_runtime.lte': bornes[1]
    };
    const premiere = await tmdb('discover/movie', params);
    const pages = Math.min(premiere.total_pages, 500);
    const dejaVus = new Set(inedits.checked ? liste.filter((f) => f.statut === 'termine').map((f) => f.tmdb_id) : []);
    for (let essai = 0; essai < 5 && pages; essai++) {
      const page = await tmdb('discover/movie', { ...params, page: 1 + Math.floor(Math.random() * pages) });
      const libres = page.results.filter((f) => !dejaVus.has(f.id));
      if (libres.length) return [libres[Math.floor(Math.random() * libres.length)]];
    }
    return [];
  });

  const aVoir = liste.filter((f) => f.statut === 'a_voir');
  const manuel = async () => {
    const nom = prompt('Titre du film ?')?.trim();
    if (!nom) return;
    try {
      const f = await ok(db.from('films').insert({ titre: nom }).select().single());
      location.hash = `films/${f.id}`;
    } catch (e) { toast(`Non enregistré : ${e.message}`); }
  };

  montrer(
    h('h1', {}, 'Mes films'),
    h('p', { className: 'manuscrit' }, `${vus} film${vus > 1 ? 's' : ''} vu${vus > 1 ? 's' : ''} en 2027 sur 52`),
    h('form', { className: 'carte ciel', onsubmit: (ev) => { ev.preventDefault(); chercher(async () => (await tmdb('search/movie', { query: titre.value, include_adult: false })).results.slice(0, 10)); } },
      h('h2', {}, 'Rechercher'), titre, h('button', { className: 'plein' }, 'Chercher'), h('button', { type: 'button', onclick: manuel }, 'Ajouter à la main')),
    h('section', { className: 'carte rose' }, h('h2', {}, 'Tirage au sort'),
      h('button', { type: 'button', className: 'plein', onclick: () => surprise(false) }, 'Surprise-moi'),
      h('details', {}, h('summary', {}, 'Avec des filtres'),
        h('label', {}, 'Genre', genre), h('label', {}, 'Décennie', decennie), h('label', {}, 'Pays', pays), h('label', {}, 'Durée', duree),
        h('label', { className: 'objectif' }, inedits, 'Pas encore vus'),
        h('button', { type: 'button', onclick: () => surprise(true) }, 'Tirer avec ces filtres')),
      aVoir.length ? h('button', { type: 'button', onclick: () => { location.hash = `films/${aVoir[Math.floor(Math.random() * aVoir.length)].id}`; } }, 'Tirer dans ma liste « À voir »') : null),
    message, resultats,
    Object.entries(STATUTS).map(([s, nom]) => {
      const groupe = liste.filter((f) => f.statut === s);
      if (s === 'termine' && groupe.length) return billets(groupe);
      return groupe.length ? h('section', {}, h('h2', {}, nom), h('div', { className: 'photos' }, groupe.map((f) => vignette(`#films/${f.id}`, f, f.note ? `${f.titre} ${'★'.repeat(f.note)}` : f.titre)))) : null;
    }),
    h('p', { className: 'mention' }, 'This product uses the TMDB API but is not endorsed or certified by TMDB.')
  );
}

async function apercuFilm(numero, tmdbId) {
  const existant = await ok(db.from('films').select('id').eq('tmdb_id', tmdbId).maybeSingle());
  if (existant) { location.replace(`#films/${existant.id}`); return; }
  const f = await detailsFilm(tmdbId);
  if (numero !== rendu) return;
  const ajouter = (statut) => h('button', { type: 'button', className: statut === 'a_voir' ? 'plein' : '', onclick: async (ev) => {
    ev.target.disabled = true;
    try {
      const ajoute = await ok(db.from('films').insert({ ...f, statut, vu_le: statut === 'termine' ? iso(new Date()) : null }).select().single());
      location.replace(`#films/${ajoute.id}`);
    } catch (e) { ev.target.disabled = false; toast(`Non enregistré : ${e.message}`); }
  } }, statut === 'a_voir' ? 'Ajouter à ma liste « À voir »' : 'Je l’ai vu');
  montrer(h('a', { className: 'bouton', href: '#films' }, '← Mes films'), h('h1', {}, f.titre),
    h('div', { className: 'grande-affiche' }, affiche(f.affiche, f.titre)), infos(f), h('p', {}, f.resume), ajouter('a_voir'), ajouter('termine'));
}

async function ficheFilm(numero, id) {
  const f = await ok(db.from('films').select('*').eq('id', id).single());
  if (numero !== rendu) return;
  let modifie = false;
  const marquer = () => { modifie = true; };
  const statut = h('select', { onchange: () => { marquer(); if (statut.value === 'termine' && !vu.value) vu.value = iso(new Date()); } }, Object.entries(STATUTS).map(([v, t]) => h('option', { value: v }, t)));
  statut.value = f.statut;
  const vu = h('input', { type: 'date', value: f.vu_le || '', onchange: marquer });
  const note = h('select', { onchange: marquer }, h('option', { value: '' }, 'Pas de note'), [1, 2, 3, 4, 5].map((n) => h('option', { value: String(n) }, '★'.repeat(n) + '☆'.repeat(5 - n))));
  note.value = f.note ? String(f.note) : '';
  const textes = [['commentaire', 'Mon commentaire'], ['critique', 'Ma critique détaillée'], ['citations', 'Citations et scènes marquantes']]
    .map(([champ, nom]) => [champ, nom, h('textarea', { value: f[champ], oninput: marquer })]);
  const sauver = async () => {
    if (!modifie) return;
    modifie = false;
    try {
      await ok(db.from('films').update({ statut: statut.value, vu_le: vu.value || null, note: Number(note.value) || null, ...Object.fromEntries(textes.map(([c, , el]) => [c, el.value])) }).eq('id', id));
      toast('Enregistré');
    } catch (e) { modifie = true; toast(`Non enregistré : ${e.message}`); }
  };
  enAttente = sauver;
  const mesPhotos = await galerie('film_id', id, () => vu.value || aujourdhui(), f.titre, sauver);
  if (numero !== rendu) return;
  montrer(h('a', { className: 'bouton', href: '#films' }, '← Mes films'), h('h1', {}, f.titre),
    f.affiche ? h('div', { className: 'grande-affiche' }, affiche(f.affiche, f.titre)) : null, infos(f), f.resume ? h('p', {}, f.resume) : null,
    h('section', { className: 'carte' }, h('label', {}, 'Statut', statut), h('label', {}, 'Vu le', vu), h('label', {}, 'Ma note', note),
      textes.map(([, nom, el]) => h('label', {}, nom, el)),
      h('button', { type: 'button', className: 'plein', onclick: () => { modifie = true; sauver(); } }, 'Enregistrer')),
    mesPhotos,
    h('button', { type: 'button', onclick: async () => {
      if (!confirm(`Supprimer « ${f.titre} » ?`)) return;
      try { await ok(db.from('films').delete().eq('id', id)); modifie = false; location.hash = 'films'; }
      catch (e) { toast(`Action impossible : ${e.message}`); }
    } }, 'Supprimer ce film'));
}

function carteTmdb() {
  const champ = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Colle ta clé ici' });
  return h('form', { className: 'carte ciel', onsubmit: async (ev) => {
    ev.preventDefault();
    try { await ok(db.from('settings').upsert({ user_id: user.id, tmdb_key: champ.value.trim() })); champ.value = ''; toast('Clé enregistrée'); }
    catch (e) { toast(`Non enregistrée : ${e.message}`); }
  } }, h('h2', {}, 'Clé TMDB (films)'), champ, h('button', { className: 'plein' }, 'Enregistrer la clé'));
}
