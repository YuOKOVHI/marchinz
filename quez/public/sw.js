// MarchinZ QUEZ — 画面の骨組みだけを端末に保存（台本の中身はアプリが localStorage に保存）
// APIの応答は保存しない（権限の切れた人に古い台本が残らないように）。
const CACHE = 'quez-shell-0.1.6';
const SHELL = ['/', '/index.html', '/login.html', '/styles.css?v=0.1.6', '/js/app.js?v=0.1.6', '/js/schedule.js', '/js/template.js', '/js/perms.js', '/js/outbox.js', '/js/login.js', '/manifest.webmanifest', '/icons/icon-192.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => {
  if (e.data === 'logout') caches.delete(CACHE);
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/') || url.pathname.startsWith('/g/')) return;
  // 通信を優先し、つながらないときだけ保存した骨組みを返す
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok && r.type === 'basic' && !r.redirected) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request).then((m) => m || caches.match('/index.html'))));
});
