// Service worker: guarda a app em cache para funcionar offline.
// Os vídeos incorporados (Instagram, TikTok, Facebook) continuam a precisar de internet.
const CACHE = 'receitas-v2';
const FILES = ['./', './index.html', './styles.css', './app.js', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Rede primeiro, para receber sempre a versão mais recente; sem ligação, usa a cópia guardada.
  // A partilha chega como index.html?url=...: sem ligação serve a página em cache, ignorando a query.
  e.respondWith(
    fetch(e.request).then((res) => {
      if (res.ok) { const c = res.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
