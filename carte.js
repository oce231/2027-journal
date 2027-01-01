'use strict';
// Carte des endroits visités, wishlist et défis surprises.
const DEFIS = [
  'Goûter un plat que tu n’as jamais mangé.', 'Prendre 5 photos de la même couleur.', 'Écouter un album d’un pays inconnu.',
  'Visiter un lieu de ta ville où tu n’es jamais allée.', 'Apprendre à dire « merci » dans 5 langues.', 'Regarder un film sorti avant 1960.',
  'Écrire une lettre à quelqu’un.', 'Faire une promenade sans téléphone.', 'Dessiner ce que tu vois par la fenêtre.',
  'Cuisiner une recette de famille.', 'Lire un poème à voix haute.', 'Créer une playlist pour la saison.'
];
let carte = null;

// Trouve les coordonnées d'un lieu avec OpenStreetMap (le nom du lieu lui est envoyé).
async function localiser(lieu) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  Object.entries({ q: lieu, format: 'json', limit: '1', 'accept-language': 'fr' }).forEach(([k, v]) => url.searchParams.set(k, v));
  const reponse = await fetch(url);
  if (!reponse.ok) throw new Error(`carte indisponible (${reponse.status})`);
  const [trouve] = await reponse.json();
  return trouve ? { lat: Number(trouve.lat), lon: Number(trouve.lon) } : { lat: null, lon: null };
}

async function pageCarte(numero) {
  const liste = (await ok(db.from('activities').select('*').order('jour', { ascending: false }))).filter((a) => a.lieu.trim());
  if (numero !== rendu) return;
  const zone = h('div', { id: 'carte' });
  const places = liste.filter((a) => a.lat != null && a.lon != null);
  const restants = liste.filter((a) => a.lat == null);
  montrer(
    h('a', { className: 'bouton', href: '#accueil' }, '← Accueil'), h('h1', {}, 'Mes endroits'),
    h('p', {}, 'Ajoute un « Lieu » à une activité : il apparaît ici.'), zone,
    restants.length ? h('button', { type: 'button', onclick: async (ev) => {
      ev.target.disabled = true;
      let trouves = 0;
      try {
        for (const a of restants) {
          const point = await localiser(a.lieu);
          if (point.lat != null) { await ok(db.from('activities').update(point).eq('id', a.id)); trouves++; }
          await new Promise((res) => setTimeout(res, 1100)); // une recherche par seconde au maximum
        }
        toast(`${trouves} lieu(x) trouvé(s) sur ${restants.length}`);
        afficher();
      } catch (e) { ev.target.disabled = false; toast(`Impossible : ${e.message}`); }
    } }, `Placer les lieux manquants (${restants.length})`) : null,
    h('div', { className: 'textes' }, liste.map(ligneActivite))
  );
  carte?.remove();
  carte = L.map(zone).setView([46.6, 2.4], 5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(carte);
  places.forEach((a) => L.circleMarker([a.lat, a.lon], { radius: 9, color: '#59446E', fillColor: '#D58DBB', fillOpacity: 0.9 })
    .bindPopup(h('div', {}, h('strong', {}, a.lieu), h('br'), h('a', { href: `#activites/${a.id}` }, `${a.titre} · ${dateCourte(a.jour)}`))).addTo(carte));
  if (places.length) carte.fitBounds(places.map((a) => [a.lat, a.lon]), { padding: [30, 30], maxZoom: 11 });
}

async function envies(numero) {
  const liste = await ok(db.from('wishes').select('*').order('created_at', { ascending: false }));
  if (numero !== rendu) return;
  const executer = async (requete) => {
    try { await ok(requete); afficher(); }
    catch (e) { toast(`Non enregistré : ${e.message}`); }
  };
  const nouveau = h('input', { type: 'text', required: true, 'aria-label': 'Nouvelle envie', placeholder: 'J’aimerais…' });
  const defi = h('p', { className: 'manuscrit' });
  const tirer = () => {
    let d = defi.textContent;
    while (d === defi.textContent) d = DEFIS[Math.floor(Math.random() * DEFIS.length)];
    defi.textContent = d;
  };
  tirer();
  const ligne = (w) => h('div', { className: 'ligne' },
    h('label', { className: 'objectif grand' }, h('input', { type: 'checkbox', checked: Boolean(w.fait_le), onchange: (ev) => executer(db.from('wishes').update({ fait_le: ev.target.checked ? iso(new Date()) : null }).eq('id', w.id)) }),
      w.fait_le ? `${w.titre} (fait le ${dateCourte(w.fait_le)})` : w.titre),
    h('button', { type: 'button', 'aria-label': `Supprimer : ${w.titre}`, onclick: () => confirm(`Supprimer « ${w.titre} » ?`) && executer(db.from('wishes').delete().eq('id', w.id)) }, '✕'));
  const afaire = liste.filter((w) => !w.fait_le);
  const faites = liste.filter((w) => w.fait_le);
  montrer(
    h('a', { className: 'bouton', href: '#accueil' }, '← Accueil'), h('h1', {}, 'Mes envies'),
    h('section', { className: 'carte vanille scotch' }, h('h2', {}, 'Défi surprise'), defi,
      h('div', { className: 'ligne' }, h('button', { type: 'button', className: 'grand', onclick: tirer }, 'Autre défi'),
        h('button', { type: 'button', className: 'grand', onclick: () => executer(db.from('wishes').insert({ titre: defi.textContent })) }, 'Je le garde'))),
    h('form', { className: 'carte rose', onsubmit: (ev) => { ev.preventDefault(); if (nouveau.value.trim()) executer(db.from('wishes').insert({ titre: nouveau.value.trim() })); } },
      h('h2', {}, 'Ma wishlist'), nouveau, h('button', { className: 'plein' }, 'Ajouter'), afaire.map(ligne)),
    faites.length ? h('section', { className: 'carte sauge' }, h('h2', {}, 'Réalisées'), faites.map(ligne)) : null
  );
}
