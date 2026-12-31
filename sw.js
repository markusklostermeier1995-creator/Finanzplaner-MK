// Gehaltsplaner Pro: startet die App aus dem Gerätespeicher, auch ohne Internet (seit v4.29.0).
// Diese Datei enthält bewusst KEINE Versionsnummer und bleibt bei normalen Releases unverändert:
// Welche Version läuft, steht nur im <title> der index.html. Gespeichert und ausgetauscht wird sie
// ausschließlich von der App selbst (storeRunningApp / installAppUpdate in index.html).
// Der Browser prüft diese Datei bei jedem Online-Start von selbst. Im Notfall lässt sich hier also eine
// Fassung veröffentlichen, die den Speicher 'gehaltsplaner-app' löscht. Die Datei nie einfach entfernen.
const APP_CACHE = 'gehaltsplaner-app';
const APP_URL = new URL('./', self.location).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function fromDevice(key, request) {
  try {
    const hit = await (await caches.open(APP_CACHE)).match(key, { ignoreVary: true });
    if (hit) return hit;
  } catch (e) { console.warn('Gerätespeicher nicht lesbar:', e); }
  return fetch(request);
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const page = url.origin + url.pathname;
  // Nur die App-Seite selbst, nicht die alte Index.html. Die Update-Prüfung (kein Seitenaufruf) geht immer ins Netz.
  if (req.mode === 'navigate' && (page === APP_URL || page === APP_URL + 'index.html')) e.respondWith(fromDevice(APP_URL, req));
  else if (url.hostname === 'cdnjs.cloudflare.com') e.respondWith(fromDevice(req.url, req));
});
