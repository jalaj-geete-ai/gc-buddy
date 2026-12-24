/* GC Buddy service worker — PWA offline shell + push scaffolding.
 *
 * Strategy:
 *  - Navigations (HTML): network-first, fall back to the cached app shell so the
 *    app opens offline.
 *  - Same-origin static assets (the hashed /static/* JS & CSS, icons):
 *    stale-while-revalidate, so they are cached after the first online visit and
 *    served instantly (and offline) thereafter.
 *  - Cross-origin requests (the /api/claude function is same-origin; Supabase and
 *    any CDN are cross-origin): untouched — always network, never served stale.
 *
 * Bump CACHE_VERSION to retire old caches on the next activate.
 */
const CACHE_VERSION = 'v1'
const SHELL_CACHE = 'gcb-shell-' + CACHE_VERSION
const RUNTIME_CACHE = 'gcb-runtime-' + CACHE_VERSION
const SHELL_URLS = ['/', '/index.html', '/manifest.json', '/icon-192.png', '/icon-512.png']

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_URLS).catch(() => {}))
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(
      keys.filter((k) => !k.endsWith(CACHE_VERSION)).map((k) => caches.delete(k))
    )
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  let url
  try { url = new URL(req.url) } catch { return }
  if (url.origin !== self.location.origin) return // leave Supabase / CDNs alone
  if (url.pathname.startsWith('/api/')) return      // never cache the AI endpoint

  // App navigations → network-first with offline shell fallback.
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const net = await fetch(req)
        const cache = await caches.open(SHELL_CACHE)
        cache.put('/index.html', net.clone())
        return net
      } catch {
        const cache = await caches.open(SHELL_CACHE)
        return (await cache.match(req)) ||
               (await cache.match('/index.html')) ||
               (await cache.match('/')) ||
               Response.error()
      }
    })())
    return
  }

  // Same-origin assets → stale-while-revalidate.
  event.respondWith((async () => {
    const cache = await caches.open(RUNTIME_CACHE)
    const cached = await caches.match(req) // any cache, incl. precached shell icons
    const network = fetch(req)
      .then((res) => { if (res && res.status === 200 && res.type === 'basic') cache.put(req, res.clone()); return res })
      .catch(() => null)
    return cached || (await network) || Response.error()
  })())
})

/* ── Web Push scaffolding (activated in a later step) ──────────────────────── */
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} }
  catch { data = { body: event.data && event.data.text ? event.data.text() : '' } }
  const title = data.title || 'GC Buddy'
  const options = {
    body: data.body || '',
    icon: data.icon || '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: data.url || '/' },
    tag: data.tag || 'gcb',
    renotify: true,
  }
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of all) {
      if ('focus' in client) { try { await client.navigate(target) } catch {} ; return client.focus() }
    }
    if (self.clients.openWindow) return self.clients.openWindow(target)
  })())
})
