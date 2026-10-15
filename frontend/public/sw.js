// Service worker do EcoRadar SP: permite instalar o app e abrir sem internet
// com a última lista de pontos carregada.
const VERSAO = 'ecoradar-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/favicon.svg'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((chaves) => Promise.all(chaves.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // mapas e fontes: sempre da rede

  // Páginas e API: tenta a rede primeiro, cai para o cache se estiver offline
  if (req.mode === 'navigate' || url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(req)
        .then((resp) => {
          const copia = resp.clone();
          if (resp.ok) caches.open(VERSAO).then((c) => c.put(req, copia));
          return resp;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('/'))),
    );
    return;
  }

  // JS/CSS/imagens (têm hash no nome): cache primeiro
  e.respondWith(
    caches.match(req).then((r) => r || fetch(req).then((resp) => {
      const copia = resp.clone();
      if (resp.ok) caches.open(VERSAO).then((c) => c.put(req, copia));
      return resp;
    })),
  );
});
