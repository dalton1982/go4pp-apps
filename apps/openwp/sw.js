const prefix = "go4pp-openwp-";
const cacheName = prefix + "v1";
const scope = new URL(self.registration.scope);
const shell = new URL("./", scope).href;
const assets = new Set([
  shell,
  ...["openwp.css", "openwp.mjs", "chat-link.mjs", "manifest.webmanifest", "icon-192.png", "icon-512.png"]
    .map(file => new URL(file, scope).href),
]);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assets])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith(prefix) && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && url.origin === scope.origin && url.pathname === scope.pathname) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName);
      return await cache.match(shell) ?? Response.error();
    }));
    return;
  }
  if (!assets.has(request.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(request) ?? await fetch(request);
  })());
});
