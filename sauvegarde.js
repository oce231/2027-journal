'use strict';
// Restaure une sauvegarde : ajoute ce qui manque, sans rien écraser ni supprimer.
async function restaurer(sauvegarde) {
  if (!Array.isArray(sauvegarde?.entries) || !Array.isArray(sauvegarde?.goals)) throw new Error('ce fichier n’est pas une sauvegarde du journal');
  const miennes = (lignes) => (lignes ?? []).map((l) => ({ ...l, user_id: user.id }));
  const ajouter = async (table, lignes, conflit = 'id') => {
    for (let i = 0; i < lignes.length; i += 500) {
      await ok(db.from(table).upsert(lignes.slice(i, i + 500), { onConflict: conflit, ignoreDuplicates: true }));
    }
  };
  // Si la même chose existe déjà sous un autre identifiant (même film, même objectif de départ), on la réutilise.
  const ajouterSansDoublon = async (table, lignes, cle, reprendre) => {
    if (!lignes.length) return new Map();
    const presents = await ok(db.from(table).select('*'));
    const correspondances = new Map();
    const nouvelles = [];
    for (const ligne of lignes) {
      const existante = ligne[cle] != null && presents.find((p) => p[cle] === ligne[cle] && p.id !== ligne.id);
      if (existante) { correspondances.set(ligne.id, existante.id); if (reprendre) await reprendre(ligne, existante); }
      else nouvelles.push(ligne);
    }
    await ajouter(table, nouvelles);
    return correspondances;
  };

  const objectifs = await ajouterSansDoublon('goals', miennes(sauvegarde.goals), 'seed_key', async (ancien, actuel) => {
    if (ancien.progress > actuel.progress) await ok(db.from('goals').update({ progress: ancien.progress }).eq('id', actuel.id));
  });
  await ajouter('activities', miennes(sauvegarde.activites));
  const films = await ajouterSansDoublon('films', miennes(sauvegarde.films), 'tmdb_id');
  const livres = await ajouterSansDoublon('books', miennes(sauvegarde.livres), 'ol_key');
  await ajouter('entries', miennes(sauvegarde.entries), 'user_id,day');
  await ajouter('writings', miennes(sauvegarde.textes));
  await ajouter('wishes', miennes(sauvegarde.envies));
  await ajouter('reviews', miennes(sauvegarde.bilans), 'user_id,month');
  await ajouter('habit_logs', miennes(sauvegarde.habitudes).map((c) => ({ ...c, goal_id: objectifs.get(c.goal_id) ?? c.goal_id })), 'goal_id,day');

  await ajouter('letters', miennes(sauvegarde.lettre), 'user_id');
  await ajouter('moments', miennes(sauvegarde.moments));

  const deja = new Set((await ok(db.from('photos').select('id'))).map((p) => p.id));
  let photos = 0;
  for (const p of sauvegarde.photos ?? []) {
    if (deja.has(p.id) || !p.image?.startsWith('data:image/')) continue;
    const { image, ...ligne } = p;
    const chemin = `${user.id}/${p.day}/${p.path.split('/').pop()}`;
    await ok(db.storage.from('photos').upload(chemin, await (await fetch(image)).blob(), { contentType: 'image/jpeg', upsert: true }));
    if (ligne.film_id) ligne.film_id = films.get(ligne.film_id) ?? ligne.film_id;
    if (ligne.book_id) ligne.book_id = livres.get(ligne.book_id) ?? ligne.book_id;
    await ajouter('photos', miennes([{ ...ligne, path: chemin }]));
    photos++;
  }
  return photos;
}

function boutonRestaurer() {
  const champ = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async () => {
    const fichier = champ.files[0];
    champ.value = '';
    if (!fichier || !confirm('Restaurer cette sauvegarde ? Ce qui existe déjà ne sera pas modifié.')) return;
    bouton.disabled = true;
    bouton.textContent = 'Restauration en cours…';
    try {
      const photos = await restaurer(JSON.parse(await fichier.text()));
      toast(`Sauvegarde restaurée (${photos} photo(s) ajoutée(s))`);
    } catch (e) { toast(`Restauration interrompue : ${e.message}`); }
    bouton.disabled = false;
    bouton.textContent = 'Restaurer une sauvegarde';
  } });
  const bouton = h('button', { type: 'button', onclick: () => champ.click() }, 'Restaurer une sauvegarde');
  return [champ, bouton];
}
