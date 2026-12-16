CACHE = 'nova-v8-ux-polish'
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll([
    './', './index.html', './radix-theme.css', './radix-app.js', './pdf-vendor.js', './ai-core.js', './ai-worker.js', './core.js', './core-wasm.js', './nova_core.wasm',
    './app.js', './style.css', './manifest.webmanifest',
    './icon-192.png', './icon-512.png'
  ])).then(() => self.skipWaiting()))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()))
})
// Cache-first for the app shell only; never intercept the landing page or API.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return
  const url = new URL(e.request.url)
  if (!url.pathname.startsWith('/app')) return
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(res => {
    const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res
  }).catch(() => caches.match('./index.html'))))
})
