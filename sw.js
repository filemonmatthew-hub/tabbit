// Offline: ambil dari jaringan dulu supaya selalu versi terbaru, kalau gagal pakai simpanan.
const CACHE = 'tabbit-v7', MESIN = 'tabbit-mesin-1';
const FILES = ['./', 'split.js', 'gabung.js', 'store.js', 'akun.js', 'foto.js', 'wizard.js', 'scan.js', 'app.js', 'icon.svg', 'icon-192.png', 'manifest.webmanifest'];
// font dan mesin baca struk ikut disimpan setelah pertama kali dipakai
const OUTSIDE = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net', 'tessdata.projectnaptha.com'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== MESIN).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  const mine = url.origin === location.origin && !url.pathname.endsWith('.apk');
  if (e.request.method !== 'GET' || url.searchParams.has('code') || !(mine || OUTSIDE.includes(url.hostname))) return;
  // mesin baca struk versinya tetap: sekali diunduh, langsung dari simpanan
  if (url.hostname === 'cdn.jsdelivr.net') {
    e.respondWith(caches.open(MESIN).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok || res.type === 'opaque') e.waitUntil(c.put(e.request, res.clone()));
      return res;
    }));
    return;
  }
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || Response.error())));
});
