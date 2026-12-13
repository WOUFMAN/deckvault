/* DeckVault – service worker : hors ligne + notifications push */
const V = 'dv-v3';
const SHELL = ['./', 'index.html', 'config.js', 'css/app.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/core.js', 'js/images.js', 'js/home.js', 'js/collection.js', 'js/affinity.js', 'js/binders.js', 'js/decks.js', 'js/tournaments.js', 'js/social.js', 'js/settings.js',
  'vendor/supabase.js', 'fonts/archivo-latin-wdth-normal.woff2', 'fonts/archivo-latin-ext-wdth-normal.woff2', 'vendor/qrcode.js', 'vendor/jspdf.umd.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'dv-data').map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin !== location.origin) { // polices Google : cache au passage
    if (/fonts\.(googleapis|gstatic)\.com/.test(u.host)) e.respondWith(caches.open(V).then(async c => (await c.match(e.request)) || fetch(e.request).then(r => { c.put(e.request, r.clone()); return r; })));
    return;
  }
  if (u.pathname.includes('/data/')) { // données : réseau d'abord, cache si hors ligne
    e.respondWith(fetch(new Request(e.request, {cache:'no-cache'})).then(r => { const cl = r.clone(); caches.open('dv-data').then(c => c.put(u.pathname, cl)); return r; }).catch(() => caches.open('dv-data').then(c => c.match(u.pathname))));
    return;
  }
  // appli : réseau d'abord (mises à jour immédiates), cache si hors ligne
  const nav = e.request.mode === 'navigate';
  let req = e.request; if (!nav) { try { req = new Request(e.request, {cache:'no-cache'}); } catch { req = e.request; } }
  e.respondWith(fetch(req).then(r => { if (r.ok) { const cl = r.clone(); caches.open(V).then(c => c.put(e.request, cl)); } return r; })
    .catch(() => caches.match(e.request, {ignoreSearch:true}).then(r => r || (nav ? caches.match('index.html') : fetch(e.request)))));
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = {title:'DeckVault', body:e.data ? e.data.text() : ''}; }
  e.waitUntil(self.registration.showNotification(d.title || 'DeckVault', {body:d.body || '', icon:'icons/icon-192.png', badge:'icons/icon-192.png', data:{url:d.url || './#collection'}}));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({type:'window'}).then(ws => { for (const w of ws) { w.navigate(e.notification.data.url); return w.focus(); } return clients.openWindow(e.notification.data.url); })); });
