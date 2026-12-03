"use strict";
const scope = new URL(self.registration.scope);
const prefix = "go4pp-public-app:" + scope.href + ":";
const cacheName = prefix + "1.0.0";
const assetNames = ["index.html", "app.css", "shared.js", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];
const assetUrls = new Set(assetNames.map(name => new URL(name, scope).href));
const shell = new URL("index.html", scope).href;

self.addEventListener("install", event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    [...assetUrls].map(url => new Request(url, { credentials: "omit", cache: "reload" })),
  )));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(prefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== scope.origin) return;
  const isShell = event.request.mode === "navigate" &&
    (url.pathname === scope.pathname || url.pathname === new URL(shell).pathname);
  const target = isShell ? shell : url.href;
  if (!assetUrls.has(target)) return;
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(target) || fetch(new Request(target, { credentials: "omit" })),
  ));
});
