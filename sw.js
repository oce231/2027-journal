// Réseau d'abord (toujours la dernière version), cache en secours. Les données Supabase ne sont jamais mises en cache.
const CACHE = 'journal-v14';
const FICHIERS = ['./', 'index.html', 'style.css', 'app.js', 'films.js', 'livres.js', 'ecriture.js', 'activites.js', 'carte.js', 'bilan.js', 'sauvegarde.js', 'souvenirs.js', 'vendor/leaflet.js', 'vendor/leaflet.css', 'config.js', 'vendor/supabase.js', 'manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
