'use strict';
// Lettre à moi-même et bocal à bons moments, à rouvrir le 31 décembre 2027.
// Le verrou est dans l'application : le contenu reste lisible dans Supabase et dans les sauvegardes.
const OUVERTURE = '2027-12-31';

async function souvenirs(numero) {
  const [lettre, moments] = await Promise.all([
    ok(db.from('letters').select('*').maybeSingle()),
    ok(db.from('moments').select('*').order('jour'))
  ]);
  if (numero !== rendu) return;
  const ouvert = iso(new Date()) >= OUVERTURE;

  let blocLettre;
  if (ouvert) {
    blocLettre = h('p', { className: 'citation' }, lettre?.texte || 'Aucune lettre cette année.');
  } else if (lettre?.scellee_le) {
    blocLettre = h('p', {}, `✉ Lettre scellée le ${dateCourte(lettre.scellee_le)}. Rendez-vous le 31 décembre.`);
  } else {
    const texte = h('textarea', { className: 'long', value: lettre?.texte ?? '', 'aria-label': 'Ma lettre', placeholder: 'Chère moi de décembre…' });
    let modifie = false;
    texte.addEventListener('input', () => { modifie = true; });
    const ecrireLettre = (scellee_le) => ok(db.from('letters').upsert({ user_id: user.id, texte: texte.value, scellee_le }));
    const sauver = async () => {
      if (!modifie) return;
      modifie = false;
      try { await ecrireLettre(null); toast('Brouillon enregistré'); }
      catch (e) { modifie = true; toast(`Non enregistré : ${e.message}`); }
    };
    enAttente = sauver;
    blocLettre = h('div', { className: 'textes' }, texte,
      h('button', { type: 'button', onclick: () => { modifie = true; sauver(); } }, 'Enregistrer le brouillon'),
      h('button', { type: 'button', className: 'plein', onclick: async () => {
        if (!texte.value.trim()) return toast('Écris d’abord quelques mots.');
        if (!confirm('Sceller la lettre ? Tu ne pourras plus la lire ni la modifier ici avant le 31 décembre.')) return;
        try { await ecrireLettre(iso(new Date())); modifie = false; afficher(); }
        catch (e) { toast(`Non scellée : ${e.message}`); }
      } }, 'Sceller la lettre'));
  }

  const mot = h('input', { type: 'text', required: true, maxLength: 280, 'aria-label': 'Un bon moment', placeholder: 'Un bon moment…' });
  montrer(
    h('a', { className: 'bouton', href: '#accueil' }, '← Accueil'), h('h1', {}, 'Pour plus tard'),
    h('section', { className: 'carte rose scotch' }, h('h2', {}, 'Lettre à moi-même'), blocLettre),
    h('form', { className: 'carte vanille', onsubmit: async (ev) => {
      ev.preventDefault();
      if (!mot.value.trim()) return;
      try { await ok(db.from('moments').insert({ texte: mot.value.trim(), jour: iso(new Date()) })); toast('Glissé dans le bocal'); afficher(); }
      catch (e) { toast(`Non enregistré : ${e.message}`); }
    } }, h('h2', {}, 'Bocal à bons moments'),
      h('div', { className: 'bocal', 'aria-hidden': 'true' }, moments.slice(-40).map((m, i) => h('span', { className: ['rose', 'lavande', 'ciel', 'sauge', 'peche'][i % 5] }))),
      h('p', {}, `${moments.length} petit${moments.length > 1 ? 's' : ''} mot${moments.length > 1 ? 's' : ''} dans le bocal`),
      ouvert ? moments.map((m) => h('p', {}, `${dateCourte(m.jour)} : ${m.texte}`)) : [mot, h('button', { className: 'plein' }, 'Glisser dans le bocal')])
  );
}
