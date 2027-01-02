'use strict';
const db = window.supabase.createClient(window.CONFIG.url, window.CONFIG.key);
const app = document.getElementById('app');
const nav = document.getElementById('nav');
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const HUMEURS = ['Super', 'Bien', 'Bof', 'Dur'];
const CHAMPS = [['texte', 'Mon journal'], ['activites', 'Mes activités'], ['souvenir', 'Souvenir, anecdote'], ['citation', 'Phrase marquante']];
let user = null;
let rendu = 0;          // évite qu'un ancien écran s'affiche après un changement de page
let enAttente = null;   // sauvegarde en cours de la fiche du jour
let moisAffiche = null;

// ---------- Outils ----------
function h(tag, props = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el) el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...enfants.flat().filter((e) => e !== null && e !== undefined && e !== false));
  return el;
}
const montrer = (...e) => app.replaceChildren(...e.flat().filter(Boolean));
function toast(message) {
  const t = document.getElementById('toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
}
async function ok(requete) {
  const { data, error } = await requete;
  if (error) throw error;
  return data;
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateDe = (s) => { const [a, m, j] = s.split('-').map(Number); return new Date(a, m - 1, j); };
const dateLongue = (s) => dateDe(s).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
// Le journal couvre 2027 : hors de cette année, on se place sur le premier ou le dernier jour.
function aujourdhui() {
  const s = iso(new Date());
  return s < '2027-01-01' ? '2027-01-01' : s > '2027-12-31' ? '2027-12-31' : s;
}
function lundiDe(s) { const d = dateDe(s); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); }
const rempli = (e) => Boolean(e.mood || CHAMPS.some(([c]) => (e[c] || '').trim()));

// ---------- Données ----------
async function objectifsDeDepart() {
  const base = [
    { seed_key: 'films', period: 'annee', month: null, title: 'Films', target: 52 },
    { seed_key: 'livres', period: 'annee', month: null, title: 'Livres', target: 12 },
    { seed_key: 'ecriture', period: 'semaine', month: null, title: 'Écrire quelques lignes', target: 3 }
  ];
  for (let m = 1; m <= 12; m++) {
    base.push({ seed_key: `experience-${m}`, period: 'mois', month: m, title: 'Une expérience spéciale', target: 1 });
    base.push({ seed_key: `films-${m}`, period: 'mois', month: m, title: 'Regarder 4 films', target: 1 });
  }
  await ok(db.from('goals').upsert(base.map((g) => ({ ...g, user_id: user.id })), { onConflict: 'user_id,seed_key', ignoreDuplicates: true }));
}
const lireObjectifs = () => ok(db.from('goals').select('*').is('deleted_at', null).order('created_at').order('seed_key'));

async function reduire(fichier) {
  const image = await createImageBitmap(fichier, { imageOrientation: 'from-image' });
  const echelle = Math.min(1, 1600 / Math.max(image.width, image.height));
  const toile = h('canvas', { width: Math.round(image.width * echelle), height: Math.round(image.height * echelle) });
  toile.getContext('2d').drawImage(image, 0, 0, toile.width, toile.height);
  return new Promise((res, rej) => toile.toBlob((b) => (b ? res(b) : rej(new Error('image illisible'))), 'image/jpeg', 0.8));
}
async function ajouterPhotos(jour, fichiers, lien) {
  const deja = await ok(db.from('photos').select('id').eq('day', jour).eq('is_main', true));
  let principale = !lien && deja.length === 0;
  for (const fichier of fichiers) {
    const chemin = `${user.id}/${jour}/${crypto.randomUUID()}.jpg`;
    await ok(db.storage.from('photos').upload(chemin, await reduire(fichier), { contentType: 'image/jpeg' }));
    await ok(db.from('photos').insert({ day: jour, path: chemin, is_main: principale, ...lien }));
    principale = false;
  }
}
async function avecLiens(photos) {
  if (!photos.length) return [];
  const liens = await ok(db.storage.from('photos').createSignedUrls(photos.map((p) => p.path), 3600));
  return photos.map((p, i) => ({ ...p, lien: liens[i].signedUrl }));
}
const champPhoto = (texte, action) => {
  const champ = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: () => champ.files.length && action([...champ.files]) });
  return [champ, h('button', { type: 'button', className: 'grand', onclick: () => champ.click() }, texte)];
};
function choixHumeur(valeur, action) {
  const boutons = HUMEURS.map((nom) => h('button', { type: 'button', 'aria-pressed': String(nom === valeur), onclick: () => {
    const choix = boutons[HUMEURS.indexOf(nom)].getAttribute('aria-pressed') === 'true' ? null : nom;
    boutons.forEach((b, i) => b.setAttribute('aria-pressed', String(HUMEURS[i] === choix)));
    action(choix);
  } }, nom));
  return h('div', { className: 'humeurs' }, boutons);
}

// Photos d'un film ou d'un livre : une principale, les autres en secondaires.
async function galerie(colonne, id, jour, titre, sauver) {
  const { data, error } = await db.from('photos').select('*').eq(colonne, id).order('created_at');
  if (error) return null; // photos-culture.sql pas encore lancé
  const photos = await avecLiens([...data].sort((a, b) => Number(b.item_main) - Number(a.item_main)));
  const action = async (travail) => {
    try { await sauver(); await travail(); afficher(); }
    catch (e) { toast(`Action impossible : ${e.message}`); }
  };
  const principale = (photoId) => action(async () => {
    await ok(db.from('photos').update({ item_main: false }).eq(colonne, id));
    await ok(db.from('photos').update({ item_main: true }).eq('id', photoId));
  });
  return h('section', { className: 'carte ciel' }, h('h2', {}, 'Mes photos'),
    h('div', { className: 'photos' }, photos.map((p) => h('div', { className: `polaroid${p.item_main ? ' principale' : ''}` },
      h('img', { src: p.lien, alt: `Photo : ${titre}` }),
      p.item_main ? null : h('button', { type: 'button', onclick: () => principale(p.id) }, 'En principale'),
      h('button', { type: 'button', onclick: () => confirm('Supprimer cette photo ?') && action(async () => {
        await ok(db.storage.from('photos').remove([p.path]));
        await ok(db.from('photos').delete().eq('id', p.id));
      }) }, 'Supprimer')))),
    h('div', { className: 'ligne' }, champPhoto('Ajouter des photos', (fichiers) => {
      toast('Envoi…');
      action(async () => {
        const avant = photos.some((p) => p.item_main);
        await ajouterPhotos(jour(), fichiers, { [colonne]: id });
        if (!avant) {
          const [premiere] = await ok(db.from('photos').select('id').eq(colonne, id).order('created_at').limit(1));
          await ok(db.from('photos').update({ item_main: true }).eq('id', premiere.id));
        }
      });
    })));
}

// ---------- Écrans ----------
function connexion() {
  nav.hidden = true;
  const email = h('input', { type: 'email', required: true, autocomplete: 'username' });
  const motDePasse = h('input', { type: 'password', required: true, autocomplete: 'current-password' });
  const bouton = h('button', { className: 'plein' }, 'Entrer');
  montrer(
    h('h1', {}, 'My 2027 Journal'),
    h('p', { className: 'manuscrit' }, 'Ton petit espace à toi.'),
    h('form', { className: 'carte rose scotch', onsubmit: async (ev) => {
      ev.preventDefault();
      bouton.disabled = true;
      const { error } = await db.auth.signInWithPassword({ email: email.value, password: motDePasse.value });
      bouton.disabled = false;
      if (error) toast(`Connexion impossible : ${error.message}`);
    } }, h('label', {}, 'E-mail', email), h('label', {}, 'Mot de passe', motDePasse), bouton)
  );
}

function caseObjectif(g) {
  return h('label', { className: 'objectif' }, h('input', { type: 'checkbox', checked: g.progress >= g.target, onchange: async (ev) => {
    const coche = ev.target.checked;
    try { await ok(db.from('goals').update({ progress: coche ? g.target : 0 }).eq('id', g.id)); }
    catch (e) { ev.target.checked = !coche; toast(`Non enregistré : ${e.message}`); }
  } }), g.title);
}

async function accueil(numero) {
  const jour = aujourdhui();
  const mois = dateDe(jour).getMonth() + 1;
  await objectifsDeDepart();
  const [objectifs, fiches, photos] = await Promise.all([
    lireObjectifs(),
    ok(db.from('entries').select('*').order('day', { ascending: false })),
    ok(db.from('photos').select('*').order('created_at', { ascending: false }).limit(4))
  ]);
  const recentes = await avecLiens(photos);
  // Si le script films.sql n'est pas encore lancé, on garde le compteur manuel.
  const { data: vus } = await db.from('films').select('id').eq('statut', 'termine').gte('vu_le', '2027-01-01').lte('vu_le', '2027-12-31');
  if (numero !== rendu) return;

  const numeroJour = Math.round((dateDe(jour) - new Date(2027, 0, 1)) / 86400000) + 1;
  const lundi = lundiDe(jour);
  const { data: ecrits } = await db.from('writings').select('jour,contenu').gte('jour', lundi).lte('jour', jour);
  if (numero !== rendu) return;
  const ecritures = new Set([
    ...fiches.filter((f) => f.day >= lundi && f.day <= jour && f.texte.trim()).map((f) => f.day),
    ...(ecrits ?? []).filter((t) => t.contenu.trim()).map((t) => t.jour)
  ]).size;
  const annuels = objectifs.filter((g) => g.period === 'annee');
  const semaine = objectifs.filter((g) => g.period === 'semaine');

  const { data: lus } = await db.from('books').select('id').eq('statut', 'termine').gte('fin', '2027-01-01').lte('fin', '2027-12-31');
  if (numero !== rendu) return;
  const auto = { films: [vus, '#films'], livres: [lus, '#livres'] };
  const compteur = (g) => auto[g.seed_key]?.[0] ? h('div', {}, h('strong', {}, `${auto[g.seed_key][0].length}/${g.target}`), g.title,
    h('a', { className: 'bouton', href: auto[g.seed_key][1] }, 'Voir')) : h('div', {}, h('strong', {}, `${g.progress}/${g.target}`), g.title,
    h('div', { className: 'ligne' }, [-1, 1].map((pas) => h('button', { type: 'button', className: 'grand', 'aria-label': `${pas > 0 ? 'Ajouter' : 'Retirer'} : ${g.title}`, onclick: async () => {
      try {
        await ok(db.from('goals').update({ progress: Math.max(0, g.progress + pas) }).eq('id', g.id));
        afficher();
      } catch (e) { toast(`Non enregistré : ${e.message}`); }
    } }, pas > 0 ? '+' : '−'))));

  // Saisie rapide : ne remplace jamais le texte déjà écrit aujourd'hui.
  const existante = fiches.find((f) => f.day === jour);
  let humeur = existante?.mood ?? null;
  const phrase = h('input', { type: 'text', placeholder: 'Ce que je veux retenir…' });
  const enregistrer = h('button', { type: 'button', className: 'plein grand', onclick: async () => {
    enregistrer.disabled = true;
    try {
      const actuelle = await ok(db.from('entries').select('texte').eq('day', jour).maybeSingle());
      const texte = [actuelle?.texte, phrase.value.trim()].filter(Boolean).join('\n');
      await ok(db.from('entries').upsert({ user_id: user.id, day: jour, mood: humeur, texte, updated_at: new Date().toISOString() }));
      toast('Enregistré');
      afficher();
    } catch (e) { toast(`Non enregistré : ${e.message}`); enregistrer.disabled = false; }
  } }, 'Enregistrer');

  // Habitudes : une coche par jour, l'historique est conservé.
  const { data: coches, error: sansHabitudes } = await db.from('habit_logs').select('*').gte('day', lundi).lte('day', jour);
  const dernier = async (table) => (await db.from(table).select('*').order('created_at', { ascending: false }).limit(3)).data ?? [];
  const [derniersFilms, derniersLivres, { data: envies }] = await Promise.all([dernier('films'), dernier('books'), db.from('wishes').select('*').is('fait_le', null).order('created_at').limit(3)]);
  if (numero !== rendu) return;
  const habitudes = objectifs.filter((g) => g.period === 'jour' || (g.period === 'semaine' && g.seed_key !== 'ecriture'));
  const habitude = (g) => {
    const faits = (coches ?? []).filter((c) => c.goal_id === g.id);
    const suivi = g.period === 'semaine' ? ` (${faits.length}/${g.target} cette semaine)` : '';
    return h('label', { className: 'objectif' }, h('input', { type: 'checkbox', checked: faits.some((c) => c.day === jour), onchange: async (ev) => {
      try {
        if (ev.target.checked) await ok(db.from('habit_logs').upsert({ user_id: user.id, goal_id: g.id, day: jour }));
        else await ok(db.from('habit_logs').delete().eq('goal_id', g.id).eq('day', jour));
        afficher();
      } catch (e) { ev.target.checked = !ev.target.checked; toast(`Non enregistré : ${e.message}`); }
    } }), `${g.title}${suivi}`);
  };
  const vignettes = (liste, page, image) => h('div', { className: 'trois' }, liste.map((x) => h('a', { className: 'polaroid', href: `#${page}/${x.id}` }, image(x), h('span', {}, x.titre))));

  // Il y a un mois : le même jour du mois précédent (ou son dernier jour).
  const d = dateDe(jour);
  const avant = iso(new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth(), 0).getDate())));
  const ancienne = fiches.find((f) => f.day === avant && rempli(f));

  montrer(
    h('header', {}, h('div', { className: 'entre' }, h('p', { className: 'date' }, dateLongue(jour)), h('a', { className: 'bouton', href: '#reglages' }, 'Réglages')), h('h1', {}, 'My 2027 Journal'),
      h('p', { className: 'manuscrit' }, 'Pas une année parfaite, une année dont on se souviendra.')),
    h('section', { className: 'carte' },
      h('div', { className: 'entre' }, h('h2', {}, 'Mon année'), h('span', {}, `Jour ${numeroJour} sur 365`)),
      h('div', { className: 'barre' }, h('div', { style: `width:${(numeroJour / 365) * 100}%` })),
      h('a', { className: 'bouton', href: '#bilan' }, 'Bilan et rétrospective'),
      h('div', { className: 'stats' }, annuels.map(compteur),
        semaine.filter((g) => g.seed_key === 'ecriture').map((g) => h('div', {}, h('strong', {}, `${ecritures}/${g.target}`), 'écritures cette semaine')))),
    ancienne ? h('section', { className: 'carte ciel scotch' }, h('h2', {}, 'Il y a un mois'),
      h('p', {}, [ancienne.mood, (ancienne.texte || ancienne.souvenir || ancienne.citation || ancienne.activites).slice(0, 140)].filter(Boolean).join(' · ')),
      h('a', { className: 'bouton', href: `#jour/${avant}` }, 'Relire cette page')) : null,
    h('section', { className: 'carte rose scotch' }, h('h2', {}, 'Aujourd’hui, je me sens…'),
      choixHumeur(humeur, (v) => { humeur = v; }),
      h('label', {}, 'Une phrase pour aujourd’hui', phrase),
      h('div', { className: 'ligne' }, champPhoto('Ajouter une photo', async (fichiers) => {
        toast('Envoi de la photo…');
        try { await ajouterPhotos(jour, fichiers); toast('Photo ajoutée'); if (!phrase.value) afficher(); }
        catch (e) { toast(`Photo non envoyée : ${e.message}`); }
      }), enregistrer)),
    h('section', { className: 'carte sauge' }, h('h2', {}, `Objectifs de ${MOIS[mois - 1]}`),
      objectifs.filter((g) => g.period === 'mois' && g.month === mois).map(caseObjectif)),
    sansHabitudes ? null : h('section', { className: 'carte vanille' }, h('h2', {}, 'Mes habitudes du jour'),
      habitudes.length ? habitudes.map(habitude) : h('a', { className: 'bouton', href: '#reglages' }, 'Créer une habitude')),
    derniersFilms.length ? h('section', {}, h('h2', {}, 'Derniers films'), vignettes(derniersFilms, 'films', (f) => affiche(f.affiche, f.titre))) : null,
    derniersLivres.length ? h('section', {}, h('h2', {}, 'Derniers livres'), vignettes(derniersLivres, 'livres', couverture)) : null,
    h('section', { className: 'carte lavande' }, h('h2', {}, 'Prochains défis'),
      (envies ?? []).length ? envies.map((w) => h('p', {}, `☆ ${w.titre}`)) : h('p', {}, 'Rien de prévu pour l’instant.'),
      h('a', { className: 'bouton', href: '#envies' }, 'Voir mes envies')),
    h('section', { className: 'carte rose' }, h('h2', {}, 'Pour plus tard'), h('p', {}, 'Ta lettre et ton bocal, à rouvrir le 31 décembre.'),
      h('a', { className: 'bouton', href: '#souvenirs' }, 'Ouvrir')),
    h('section', { className: 'carte peche' }, h('h2', {}, 'Mes découvertes'),
      h('p', {}, 'Musique, sorties, apprentissages, projets…'),
      h('a', { className: 'bouton', href: '#activites' }, 'Ouvrir mes découvertes'),
      h('div', { className: 'ligne' }, h('a', { className: 'bouton grand', href: '#carte' }, 'Ma carte'), h('a', { className: 'bouton grand', href: '#envies' }, 'Mes envies'))),
    h('section', { className: 'carte ciel' }, h('h2', {}, 'Dernières pages'),
      fiches.some(rempli) ? fiches.filter(rempli).slice(0, 3).map((f) => h('a', { className: 'bouton', href: `#jour/${f.day}` }, dateLongue(f.day)))
        : h('p', {}, 'Ta première page t’attend.')),
    recentes.length ? h('section', {}, h('h2', {}, 'Mes souvenirs récents'),
      h('div', { className: 'photos' }, recentes.map((p) => h('a', { className: 'polaroid', href: `#jour/${p.day}` }, h('img', { src: p.lien, alt: `Photo du ${dateLongue(p.day)}` }))))) : null
  );
}

async function calendrier(numero) {
  moisAffiche ??= dateDe(aujourdhui()).getMonth();
  const m = moisAffiche;
  const nombre = new Date(2027, m + 1, 0).getDate();
  const debut = iso(new Date(2027, m, 1));
  const fin = iso(new Date(2027, m, nombre));
  const [fiches, photos] = await Promise.all([
    ok(db.from('entries').select('*').gte('day', debut).lte('day', fin)),
    ok(db.from('photos').select('day').gte('day', debut).lte('day', fin))
  ]);
  const { data: actives } = await db.from('activities').select('jour').gte('jour', debut).lte('jour', fin);
  if (numero !== rendu) return;
  const vides = (new Date(2027, m, 1).getDay() + 6) % 7;
  const cases = Array.from({ length: nombre }, (_, i) => {
    const jour = iso(new Date(2027, m, i + 1));
    const f = fiches.find((x) => x.day === jour);
    const marques = [f?.texte.trim() && '✎', (f?.activites.trim() || actives?.some((a) => a.jour === jour)) && '★', photos.some((p) => p.day === jour) && '▣'].filter(Boolean).join('');
    const classes = [(f && rempli(f)) || marques ? 'rempli' : '', jour === iso(new Date()) ? 'aujourdhui' : ''].join(' ');
    return h('a', { href: `#jour/${jour}`, className: classes, 'aria-label': dateLongue(jour) }, String(i + 1), h('small', {}, marques));
  });
  const fleche = (pas, texte, nom) => h('button', { type: 'button', disabled: m + pas < 0 || m + pas > 11, 'aria-label': nom, onclick: () => { moisAffiche = m + pas; afficher(); } }, texte);
  montrer(
    h('div', { className: 'entre' }, fleche(-1, '←', 'Mois précédent'), h('h1', {}, `${MOIS[m]} 2027`), fleche(1, '→', 'Mois suivant')),
    h('div', { className: 'calendrier' }, ['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => h('span', { className: 'entete' }, d)),
      Array.from({ length: vides }, () => h('span')), cases),
    h('p', {}, '✎ écriture · ★ activité · ▣ photo')
  );
}

async function fiche(numero, jour) {
  const [donnees, photos] = await Promise.all([
    ok(db.from('entries').select('*').eq('day', jour).maybeSingle()),
    ok(db.from('photos').select('*').eq('day', jour).order('is_main', { ascending: false }).order('created_at'))
  ]);
  const avec = await avecLiens(photos);
  const objectifs = await lireObjectifs();
  const { data: duJour } = await db.from('activities').select('*').eq('jour', jour);
  if (numero !== rendu) return;

  const valeurs = { mood: donnees?.mood ?? null, texte: '', activites: '', souvenir: '', citation: '' };
  CHAMPS.forEach(([c]) => { valeurs[c] = donnees?.[c] ?? ''; });
  const etat = h('p', { role: 'status' }, donnees ? 'Enregistré' : '');
  const cle = `brouillon-${user.id}-${jour}`;
  let minuteur = null;
  let modifie = false;
  let file = Promise.resolve();

  const sauver = () => {
    clearTimeout(minuteur);
    if (!modifie) return file;
    modifie = false;
    const copie = { ...valeurs };
    file = file.then(async () => {
      try {
        await ok(db.from('entries').upsert({ user_id: user.id, day: jour, ...copie, updated_at: new Date().toISOString() }));
        if (!modifie) { try { localStorage.removeItem(cle); } catch {} }
        etat.textContent = 'Enregistré';
      } catch (e) {
        modifie = true;
        etat.textContent = `Non enregistré (${e.message}). Ton texte est gardé sur cet appareil.`;
      }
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
  // Un brouillon resté sur l'appareil (coupure d'internet) est repris.
  let brouillon = null;
  try { brouillon = JSON.parse(localStorage.getItem(cle)); } catch {}
  if (brouillon) Object.assign(valeurs, brouillon);
  enAttente = sauver;

  const voisin = (pas, texte) => {
    const d = dateDe(jour);
    d.setDate(d.getDate() + pas);
    return d.getFullYear() === 2027 ? h('a', { className: 'bouton', href: `#jour/${iso(d)}` }, texte) : h('span');
  };
  const action = async (travail) => {
    try { await sauver(); await travail(); afficher(); }
    catch (e) { toast(`Action impossible : ${e.message}`); }
  };
  const polaroid = (p) => h('div', { className: `polaroid${p.is_main ? ' principale' : ''}` },
    h('img', { src: p.lien, alt: p.is_main ? 'Photo principale' : 'Photo secondaire' }),
    p.is_main ? null : h('button', { type: 'button', onclick: () => action(async () => {
      await ok(db.from('photos').update({ is_main: false }).eq('day', jour));
      await ok(db.from('photos').update({ is_main: true }).eq('id', p.id));
    }) }, 'En principale'),
    h('button', { type: 'button', onclick: () => confirm('Supprimer cette photo ?') && action(async () => {
      await ok(db.storage.from('photos').remove([p.path]));
      await ok(db.from('photos').delete().eq('id', p.id));
    }) }, 'Supprimer'));

  const mois = dateDe(jour).getMonth() + 1;
  montrer(
    h('div', { className: 'entre' }, voisin(-1, '← Veille'), voisin(1, 'Lendemain →')),
    h('h1', {}, dateLongue(jour)),
    h('section', { className: 'carte rose' }, h('h2', {}, 'Mon humeur'), choixHumeur(valeurs.mood, (v) => changer('mood', v))),
    h('section', { className: 'carte' }, CHAMPS.map(([c, nom]) => h('label', {}, nom, h('textarea', { value: valeurs[c], oninput: (ev) => changer(c, ev.target.value) }))),
      h('button', { type: 'button', className: 'plein', onclick: () => { modifie = true; sauver(); } }, 'Enregistrer'), etat),
    h('section', { className: 'carte vanille' }, h('h2', {}, 'Découvertes du jour'), (duJour ?? []).map(ligneActivite),
      h('a', { className: 'bouton', href: '#activites' }, 'Ajouter une activité')),
    h('section', { className: 'carte ciel' }, h('h2', {}, 'Photos'), h('div', { className: 'photos' }, avec.map(polaroid)),
      h('div', { className: 'ligne' }, champPhoto('Ajouter des photos', (fichiers) => { toast('Envoi…'); action(() => ajouterPhotos(jour, fichiers)); }))),
    h('section', { className: 'carte sauge' }, h('h2', {}, `Objectifs de ${MOIS[mois - 1]}`),
      objectifs.filter((g) => g.period === 'mois' && g.month === mois).map(caseObjectif))
  );
  if (brouillon) { modifie = true; sauver(); }
}

// Une table dont le script SQL n'est pas lancé est vide ; toute autre erreur arrête l'export.
async function toutLire(table) {
  const { data, error } = await db.from(table).select('*');
  if (error && !['42P01', 'PGRST205'].includes(error.code)) throw error;
  return data ?? [];
}
async function exporter() {
  toast('Préparation de la sauvegarde…');
  const [entries, photos, goals] = await Promise.all(['entries', 'photos', 'goals'].map(async (table) => {
    const tout = [];
    for (let i = 0; ; i += 1000) {
      const page = await ok(db.from(table).select('*').order(table === 'entries' ? 'day' : 'id').range(i, i + 999));
      tout.push(...page);
      if (page.length < 1000) return tout;
    }
  }));
  for (const p of photos) {
    const blob = await ok(db.storage.from('photos').download(p.path));
    p.image = await new Promise((res) => { const l = new FileReader(); l.onload = () => res(l.result); l.readAsDataURL(blob); });
  }
  const mesFilms = await toutLire('films');
  const mesLivres = await toutLire('books');
  const mesTextes = await toutLire('writings');
  const mesActivites = await toutLire('activities');
  const mesEnvies = await toutLire('wishes');
  const mesBilans = await toutLire('reviews');
  const mesCoches = await toutLire('habit_logs');
  const maLettre = await toutLire('letters');
  const mesMoments = await toutLire('moments');
  const url = URL.createObjectURL(new Blob([JSON.stringify({ exporte_le: new Date().toISOString(), entries, photos, goals, films: mesFilms, livres: mesLivres, textes: mesTextes, activites: mesActivites, envies: mesEnvies, bilans: mesBilans, habitudes: mesCoches, lettre: maLettre, moments: mesMoments })], { type: 'application/json' }));
  h('a', { href: url, download: `journal-2027-${iso(new Date())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function reglages(numero) {
  await objectifsDeDepart();
  const objectifs = await lireObjectifs();
  if (numero !== rendu) return;
  const executer = async (travail, message) => {
    try { await travail(); toast(message); afficher(); }
    catch (e) { toast(`Action impossible : ${e.message}`); }
  };
  const ligne = (g) => {
    const titre = h('input', { type: 'text', value: g.title, 'aria-label': 'Nom de l’objectif' });
    const cible = g.period === 'mois' || g.period === 'jour' ? null : h('input', { type: 'number', min: 1, value: g.target, 'aria-label': `Nombre visé : ${g.title}`, style: 'width:80px' });
    return h('div', { className: 'ligne' }, h('div', { className: 'grand' }, titre), cible,
      h('button', { type: 'button', onclick: () => executer(() => ok(db.from('goals').update({ title: titre.value.trim() || g.title, target: Math.max(1, Number(cible?.value) || g.target) }).eq('id', g.id)), 'Modifié') }, 'OK'),
      h('button', { type: 'button', 'aria-label': `Supprimer : ${g.title}`, onclick: () => confirm(`Supprimer « ${g.title} » ?`) && executer(() => ok(db.from('goals').update({ deleted_at: new Date().toISOString() }).eq('id', g.id)), 'Supprimé') }, '✕'));
  };
  const periode = h('select', {}, h('option', { value: '0' }, 'Toute l’année'), h('option', { value: 'jour' }, 'Habitude : chaque jour'), h('option', { value: 'semaine' }, 'Habitude : chaque semaine'), MOIS.map((nom, i) => h('option', { value: String(i + 1) }, nom)));
  periode.value = String(dateDe(aujourdhui()).getMonth() + 1);
  const nouveau = h('input', { type: 'text', required: true });
  const fois = h('input', { type: 'number', min: 1, value: 1 });
  const groupe = (titre, liste) => liste.length ? h('section', { className: 'carte' }, h('h2', {}, titre), liste.map(ligne)) : null;

  montrer(
    h('h1', {}, 'Réglages'),
    h('form', { className: 'carte vanille', onsubmit: (ev) => {
      ev.preventDefault();
      const habitude = ['jour', 'semaine'].includes(periode.value) ? periode.value : null;
      const m = habitude ? 0 : Number(periode.value);
      executer(() => ok(db.from('goals').insert({ period: habitude ?? (m ? 'mois' : 'annee'), month: m || null, title: nouveau.value.trim(), target: habitude === 'jour' || m ? 1 : Math.max(1, Number(fois.value) || 1) })), 'Objectif ajouté');
    } }, h('h2', {}, 'Nouvel objectif'), h('label', {}, 'Quoi ?', nouveau), h('label', {}, 'Quand ?', periode), h('label', {}, 'Combien de fois ? (année ou semaine)', fois), h('button', { className: 'plein' }, 'Ajouter')),
    groupe('Année et habitudes', objectifs.filter((g) => g.period !== 'mois')),
    MOIS.map((nom, i) => groupe(nom[0].toUpperCase() + nom.slice(1), objectifs.filter((g) => g.month === i + 1))),
    carteTmdb(),
    h('section', { className: 'carte' }, h('label', { className: 'objectif' }, h('input', { type: 'checkbox', checked: document.documentElement.dataset.theme === 'sombre', onchange: (ev) => {
      document.documentElement.dataset.theme = ev.target.checked ? 'sombre' : '';
      try { localStorage.setItem('theme', document.documentElement.dataset.theme); } catch {}
    } }), 'Mode sombre')),
    h('section', { className: 'carte peche' }, h('h2', {}, 'Mes données'),
      h('button', { type: 'button', onclick: () => exporter().catch((e) => toast(`Export impossible : ${e.message}`)) }, 'Télécharger une sauvegarde'),
      boutonRestaurer(),
      h('button', { type: 'button', onclick: () => db.auth.signOut() }, 'Me déconnecter'))
  );
}

// ---------- Navigation ----------
async function afficher() {
  const numero = ++rendu;
  if (enAttente) { const sauver = enAttente; enAttente = null; await sauver(); }
  if (numero !== rendu) return;
  if (!user) return connexion();
  nav.hidden = false;
  const [page = 'accueil', parametre] = location.hash.slice(1).split('/');
  nav.querySelectorAll('a').forEach((a) => a.toggleAttribute('aria-current', false));
  nav.querySelector(`[data-page="${page || 'accueil'}"]`)?.setAttribute('aria-current', 'page');
  try {
    if (page === 'calendrier') await calendrier(numero);
    else if (page === 'jour') await fiche(numero, /^2027-\d\d-\d\d$/.test(parametre) ? parametre : aujourdhui());
    else if (page === 'films') await films(numero, parametre, location.hash.split('/')[2]);
    else if (page === 'livres') await livres(numero, parametre);
    else if (page === 'ecrire') await ecrire(numero, parametre);
    else if (page === 'activites') await activites(numero, parametre);
    else if (page === 'carte') await pageCarte(numero);
    else if (page === 'envies') await envies(numero);
    else if (page === 'bilan') await bilan(numero, parametre);
    else if (page === 'souvenirs') await souvenirs(numero);
    else if (page === 'reglages') await reglages(numero);
    else await accueil(numero);
  } catch (e) {
    if (numero !== rendu) return;
    montrer(h('h1', {}, 'Oups'), h('p', {}, `Impossible de charger : ${e.message}`), h('button', { type: 'button', onclick: afficher }, 'Réessayer'));
  }
}

addEventListener('hashchange', () => { scrollTo(0, 0); afficher(); });
addEventListener('pagehide', () => enAttente?.());
db.auth.onAuthStateChange((_evenement, session) => {
  const nouveau = session?.user ?? null;
  if (nouveau?.id === user?.id && app.dataset.pret) return;
  app.dataset.pret = '1';
  user = nouveau;
  setTimeout(afficher, 0); // hors du verrou d'authentification de Supabase
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
