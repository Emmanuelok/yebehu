// Notices on the phone, and a kind word when there is no signal. Prices are never served from an old copy.
const V = 'yb-1';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(['/offline.html'])).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== V).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => { if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html'))); });
self.addEventListener('push', (e) => { let m = {}; try { m = e.data.json(); } catch {} e.waitUntil(self.registration.showNotification(m.title || 'Yɛbɛhu', { body: m.body || '', icon: '/icon-192.png', badge: '/badge.png', data: { href: m.href || '/' } })); });
self.addEventListener('notificationclick', (e) => { e.notification.close(); const to = new URL(e.notification.data.href, self.location.origin); if (to.origin !== self.location.origin) return; e.waitUntil(self.clients.matchAll({ type: 'window' }).then((w) => { const o = w[0]; return o ? o.navigate(to.href).then((c) => c && c.focus()) : self.clients.openWindow(to.href); })); });
