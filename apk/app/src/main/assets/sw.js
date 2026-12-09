const CACHE = 'printdock-0071a7620261209'
const STABLE = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png']
self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE)
  const r = await Promise.allSettled(STABLE.map(u => fetch(u).then(x => {
    if (!x.ok) throw new Error(u + ' ' + x.status); cache.put(u, x)
  })))
  r.filter(s => s.status === 'rejected').forEach(s => console.warn('sw precache skipped', s.reason.message))
})()))
self.addEventListener('activate', e => e.waitUntil((async () => {
  const keys = await caches.keys()
  await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
  await self.clients.claim()
})()))
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then(r => { const c = r.clone();
      caches.open(CACHE).then(x => x.put('index.html', c)).catch(() => {})
      return r }).catch(() => caches.match('index.html')))
    return
  }
  e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => {
    const c = r.clone()
    if (r.ok && r.url.origin === self.location.origin)
      caches.open(CACHE).then(x => x.put(e.request, c)).catch(() => {})
    return r
  })))
})
