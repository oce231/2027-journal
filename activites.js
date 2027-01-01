'use strict';
// Découvertes et activités.
const FAMILLES = [
  ['Musique', 'Albums, artistes, chansons, concerts, comédies musicales', 'lavande'],
  ['Sorties et voyages', 'Destinations, promenades, spectacles, visites', 'ciel'],
  ['Apprentissage', 'Langues, histoire, sciences, nouvelles compétences', 'sauge'],
  ['Créativité et projets', 'Créations, projets personnels', 'peche'],
  ['Photographie et souvenirs', 'Photos, moments particuliers', 'rose'],
  ['Expérience du mois', 'Une expérience spéciale par mois', 'vanille']
];
const ligneActivite = (a) => h('a', { className: 'bouton', href: `#activites/${a.id}` }, `${a.titre} · ${dateCourte(a.jour)}`);

async function activites(numero, id) {
  if (id) return ficheActivite(numero, id);
  const liste = await ok(db.from('activities').select('*').order('jour', { ascending: false }));
  if (numero !== rendu) return;
  const categorie = h('select', {}, FAMILLES.map(([nom]) => h('option', { value: nom }, nom)));
  const titre = h('input', { type: 'text', required: true });
  const jour = h('input', { type: 'date', required: true, value: aujourdhui(), min: '2027-01-01', max: '2027-12-31' });
  montrer(
    h('a', { className: 'bouton', href: '#accueil' }, '← Accueil'),
    h('h1', {}, 'Mes découvertes'),
    h('form', { className: 'carte vanille scotch', onsubmit: async (ev) => {
      ev.preventDefault();
      try {
        const a = await ok(db.from('activities').insert({ categorie: categorie.value, titre: titre.value.trim(), jour: jour.value }).select().single());
        location.hash = `activites/${a.id}`;
      } catch (e) { toast(`Non enregistré : ${e.message}`); }
    } }, h('h2', {}, 'Nouvelle activité'), h('label', {}, 'Catégorie', categorie), h('label', {}, 'Titre', titre), h('label', {}, 'Date', jour), h('button', { className: 'plein' }, 'Ajouter')),
    FAMILLES.map(([nom, aide, couleur]) => {
      const groupe = liste.filter((a) => a.categorie === nom);
      return h('section', { className: `carte ${couleur}` }, h('h2', {}, `${nom} (${groupe.length})`),
        groupe.length ? groupe.map(ligneActivite) : h('p', {}, aide));
    })
  );
}

async function ficheActivite(numero, id) {
  const a = await ok(db.from('activities').select('*').eq('id', id).single());
  const photos = await avecLiens(await ok(db.from('photos').select('*').eq('activity_id', id).order('created_at')));
  if (numero !== rendu) return;
  let modifie = false;
  const marquer = () => { modifie = true; };
  const champs = {
    titre: h('input', { type: 'text', value: a.titre, oninput: marquer }),
    categorie: h('select', { onchange: marquer }, FAMILLES.map(([nom]) => h('option', { value: nom }, nom))),
    jour: h('input', { type: 'date', value: a.jour, min: '2027-01-01', max: '2027-12-31', onchange: marquer }),
    lieu: h('input', { type: 'text', value: a.lieu, placeholder: 'Facultatif', oninput: marquer }),
    description: h('textarea', { value: a.description, oninput: marquer }),
    note_perso: h('textarea', { value: a.note_perso, oninput: marquer })
  };
  champs.categorie.value = a.categorie;
  const sauver = async () => {
    if (!modifie) return;
    modifie = false;
    try {
      const valeurs = Object.fromEntries(Object.entries(champs).map(([c, el]) => [c, el.value]));
      valeurs.titre = valeurs.titre.trim() || a.titre;
      valeurs.jour = valeurs.jour || a.jour;
      // Position sur la carte (seulement si carte.sql a été lancé).
      if ('lat' in a && valeurs.lieu.trim() !== a.lieu.trim()) {
        try { Object.assign(valeurs, valeurs.lieu.trim() ? await localiser(valeurs.lieu) : { lat: null, lon: null }); }
        catch { Object.assign(valeurs, { lat: null, lon: null }); } // à replacer depuis la carte
      }
      await ok(db.from('activities').update(valeurs).eq('id', id));
      a.lieu = valeurs.lieu;
      await ok(db.from('photos').update({ day: valeurs.jour }).eq('activity_id', id));
      toast('Enregistré');
    } catch (e) { modifie = true; toast(`Non enregistré : ${e.message}`); }
  };
  enAttente = sauver;
  montrer(
    h('a', { className: 'bouton', href: '#activites' }, '← Mes découvertes'), h('h1', {}, a.titre),
    h('section', { className: 'carte' },
      [['Titre', 'titre'], ['Catégorie', 'categorie'], ['Date', 'jour'], ['Lieu', 'lieu'], ['Description', 'description'], ['Ma note personnelle', 'note_perso']].map(([nom, c]) => h('label', {}, nom, champs[c])),
      h('button', { type: 'button', className: 'plein', onclick: () => { modifie = true; sauver(); } }, 'Enregistrer')),
    h('section', { className: 'carte ciel' }, h('h2', {}, 'Photos'),
      h('div', { className: 'photos' }, photos.map((p) => h('div', { className: 'polaroid' }, h('img', { src: p.lien, alt: `Photo : ${a.titre}` }),
        h('button', { type: 'button', onclick: async () => {
          if (!confirm('Supprimer cette photo ?')) return;
          try {
            await sauver();
            await ok(db.storage.from('photos').remove([p.path]));
            await ok(db.from('photos').delete().eq('id', p.id));
            afficher();
          } catch (e) { toast(`Action impossible : ${e.message}`); }
        } }, 'Supprimer')))),
      h('div', { className: 'ligne' }, champPhoto('Ajouter des photos', async (fichiers) => {
        toast('Envoi…');
        try { await sauver(); await ajouterPhotos(champs.jour.value || a.jour, fichiers, { activity_id: id }); afficher(); }
        catch (e) { toast(`Photo non envoyée : ${e.message}`); }
      }))),
    h('button', { type: 'button', onclick: async () => {
      if (!confirm(`Supprimer « ${a.titre} » ? Ses photos resteront sur la fiche du jour.`)) return;
      try { await ok(db.from('activities').delete().eq('id', id)); modifie = false; location.hash = 'activites'; }
      catch (e) { toast(`Action impossible : ${e.message}`); }
    } }, 'Supprimer l’activité')
  );
}
