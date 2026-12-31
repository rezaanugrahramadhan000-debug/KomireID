const CACHE = 'komire-v3';
// Gambar yang pernah dibuka disimpan di HP (maks. 500), jadi tidak diunduh ulang.
const GAMBAR = 'gambar-v1';
async function gambar(e) {
  const c = await caches.open(GAMBAR);
  const simpan = await c.match(e.request);
  if (simpan) return simpan;
  const r = await fetch(e.request);
  if (r.ok) e.waitUntil(c.put(e.request, r.clone()).then(async () => {
    const k = await c.keys();
    await Promise.all(k.slice(0, Math.max(0, k.length - 500)).map((x) => c.delete(x)));
  }).catch(() => {}));
  return r;
}
const AWAL = ['/', '/emoji.js', '/manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(AWAL)).then(() => self.skipWaiting())));
// Hanya hapus cache lama milik service worker; cache 'unduhan' (chapter offline) jangan disentuh.
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('komire-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  const emoji = u.pathname.includes('emoji-datasource-apple');
  const sendiri = u.origin === location.origin;
  if (sendiri && (u.pathname === '/img' || u.pathname.startsWith('/cover/'))) return e.respondWith(gambar(e));
  if (!emoji && (!sendiri || /^\/(api|img|cover)(\/|$)/.test(u.pathname))) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const simpan = await c.match(e.request);
    const ambil = () => fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (emoji) return simpan || ambil();
    // File sendiri: jaringan dulu supaya update langsung masuk, cache kalau offline.
    return ambil().catch(() => simpan || Response.error());
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = '/#' + (e.notification.data || 'beranda');
  e.waitUntil(clients.matchAll({ type: 'window' }).then((w) => (w[0] ? w[0].navigate(url).then((c) => c?.focus()) : clients.openWindow(url))));
});
