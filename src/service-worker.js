const cachePrefix = 'daily-studio-static-';
const cacheName = cachePrefix + '__EDITOR_BUILD__';
const assets = new Set('__EDITOR_FILES__');

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => (
    cache.addAll(['/index.html', ...assets].map((url) => new Request(url, { cache: 'reload' })))
  )));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return await cache.match('/index.html') ?? Response.error();
    }));
  } else if (assets.has(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) => (
      await cache.match(url.pathname) ?? fetch(request)
    )));
  }
});
