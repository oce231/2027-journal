'use strict';
// Bilan du mois et rétrospective de l'année (calculés à partir de ce qui est enregistré).
async function bilan(numero, parametre) {
  const m = parametre === 'annee' ? 0 : Math.min(12, Math.max(1, Number(parametre) || dateDe(aujourdhui()).getMonth() + 1));
  const debut = iso(new Date(2027, m ? m - 1 : 0, 1));
  const fin = iso(new Date(2027, m || 12, 0));
  const dans = (jour) => Boolean(jour) && jour >= debut && jour <= fin;
  // Une rubrique dont le script SQL n'est pas lancé est simplement vide.
  const lire = async (table) => (await db.from(table).select('*')).data ?? [];
  const [fiches, textes, filmsTous, livresTous, actives, envies, photos] = await Promise.all(
    ['entries', 'writings', 'films', 'books', 'activities', 'wishes', 'photos'].map(lire));
  const [coches, objectifs] = await Promise.all(['habit_logs', 'goals'].map(lire));
  const note = m ? await db.from('reviews').select('texte').eq('month', m).maybeSingle() : null;

  const f = fiches.filter((x) => dans(x.day)).sort((a, b) => a.day.localeCompare(b.day));
  const vus = filmsTous.filter((x) => x.statut === 'termine' && dans(x.vu_le));
  const lus = livresTous.filter((x) => x.statut === 'termine' && dans(x.fin));
  const faites = actives.filter((x) => dans(x.jour));
  const joursEcrits = new Set([...f.filter((x) => x.texte.trim()).map((x) => x.day), ...textes.filter((x) => x.contenu.trim() && dans(x.jour)).map((x) => x.jour)]).size;
  const images = await avecLiens(photos.filter((p) => dans(p.day) && p.is_main).sort((a, b) => a.day.localeCompare(b.day)));
  if (numero !== rendu) return;

  const citations = [
    ...f.filter((x) => x.citation.trim()).map((x) => [x.citation, dateCourte(x.day)]),
    ...vus.filter((x) => x.citations.trim()).map((x) => [x.citations, x.titre]),
    ...lus.filter((x) => x.citations.trim()).map((x) => [x.citations, x.titre])
  ];
  const humeurs = HUMEURS.map((nom) => [nom, f.filter((x) => x.mood === nom).length]);
  const maximum = Math.max(1, ...humeurs.map(([, n]) => n));
  const chiffre = (n, nom) => h('div', {}, h('strong', {}, String(n)), nom);
  const liste = (titre, elements, couleur) => elements.length ? h('section', { className: `carte ${couleur}` }, h('h2', {}, titre), elements) : null;

  const periode = h('select', { 'aria-label': 'Période', onchange: () => { location.hash = `bilan/${periode.value}`; } },
    h('option', { value: 'annee' }, 'Toute l’année 2027'), MOIS.map((nom, i) => h('option', { value: String(i + 1) }, `${nom[0].toUpperCase()}${nom.slice(1)}`)));
  periode.value = m ? String(m) : 'annee';

  let ressenti = null;
  if (note && !note.error) {
    const texte = h('textarea', { value: note.data?.texte ?? '', 'aria-label': 'Mon ressenti', placeholder: 'Ce que je retiens de ce mois…' });
    let modifie = false;
    texte.addEventListener('input', () => { modifie = true; });
    const sauver = async () => {
      if (!modifie) return;
      modifie = false;
      try { await ok(db.from('reviews').upsert({ user_id: user.id, month: m, texte: texte.value })); toast('Enregistré'); }
      catch (e) { modifie = true; toast(`Non enregistré : ${e.message}`); }
    };
    enAttente = sauver;
    ressenti = h('section', { className: 'carte rose scotch' }, h('h2', {}, 'Mon ressenti'), texte,
      h('button', { type: 'button', className: 'plein', onclick: () => { modifie = true; sauver(); } }, 'Enregistrer'));
  }

  montrer(
    h('a', { className: 'bouton', href: '#accueil' }, '← Accueil'),
    h('h1', {}, m ? `Bilan de ${MOIS[m - 1]}` : 'Ma rétrospective'), periode,
    h('section', { className: 'carte' }, h('div', { className: 'stats' },
      chiffre(f.filter(rempli).length, 'pages de journal'), chiffre(joursEcrits, 'jours d’écriture'), chiffre(faites.length, 'activités'),
      chiffre(vus.length, 'films'), chiffre(lus.length, 'livres'), chiffre(envies.filter((w) => dans(w.fait_le)).length, 'envies réalisées'))),
    h('section', { className: 'carte sauge' }, h('h2', {}, 'Mes humeurs'), humeurs.map(([nom, n]) => h('div', {},
      h('div', { className: 'entre' }, h('span', {}, nom), h('span', {}, `${n} jour${n > 1 ? 's' : ''}`)),
      h('div', { className: 'barre' }, h('div', { style: `width:${(n / maximum) * 100}%` }))))),
    ressenti,
    liste('Habitudes', objectifs.map((g) => [g, coches.filter((c) => c.goal_id === g.id && dans(c.day)).length]).filter(([, n]) => n)
      .map(([g, n]) => h('p', {}, `${g.title} : ${n} jour${n > 1 ? 's' : ''}`)), 'sauge'),
    images.length ? h('section', {}, h('h2', {}, 'En images'), h('div', { className: 'photos' }, images.map((p) =>
      h('a', { className: 'polaroid', href: `#jour/${p.day}` }, h('img', { src: p.lien, alt: `Photo du ${dateCourte(p.day)}` }), h('span', {}, dateCourte(p.day)))))) : null,
    liste('Activités', faites.map(ligneActivite), 'ciel'),
    liste('Films vus', vus.map((x) => h('a', { className: 'bouton', href: `#films/${x.id}` }, x.titre)), 'peche'),
    liste('Livres lus', lus.map((x) => h('a', { className: 'bouton', href: `#livres/${x.id}` }, x.titre)), 'lavande'),
    liste('Citations', citations.map(([texte, source]) => h('div', {}, h('p', { className: 'manuscrit citation' }, texte), h('small', {}, source))), 'vanille')
  );
}
