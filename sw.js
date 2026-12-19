const CACHE_NAME = 'loopie-cache-v18'; // Pixel-Welten und Einstiegstutorial

const ASSETS = [
  './',
  './index.html',
  './loopie.css',
  './loopie.js?v=18',
  './loopie-rpg-core.js?v=18',
  './loopie-pixel.js?v=18',
  './loopie-rpg-ui.js?v=18',
  './loopie-rpg.css?v=18',
  './loopie-tutorial.js?v=18',
  './loopie-tutorial.css?v=18',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

// 1. Installieren: Dateien in den Cache laden
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS);
    })
  );
});

// 2. Aktivieren: Alten Cache sauber löschen (lässt localStorage in Ruhe!)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
});

// 3. Strategie: "Stale-While-Revalidate" (Perfekt für Loopie!)
self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request).then((networkResponse) => {
        if (networkResponse.status === 200 && event.request.url.startsWith('http')) {
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, networkResponse.clone());
          });
        }
        return networkResponse;
      }).catch(() => {
        // Offline-Sicherheitsnetz
      });
      return cachedResponse || fetchPromise;
    })
  );
});

// Hört auf den Befehl aus der index.html, das Update jetzt zu aktivieren
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || './', self.registration.scope).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
      return existing ? existing.focus() : self.clients.openWindow(targetUrl);
    })
  );
});
