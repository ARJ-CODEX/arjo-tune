/* ARJO Tune offline shell. Copyright (c) A.R.J. All rights reserved. */
"use strict";
const CACHE = "arjo-tune-v7";
const ASSETS = ["./", "index.html", "arj-home.webp", "arj-donate.webp", "style.css", "core.js", "guide.js", "app.js",
  "locale-en.js", "manifest.webmanifest", "icon.svg", "icon-192.png", "icon-512.png",
  "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico"];
self.addEventListener("install", (event) => {
  /* Cache each asset independently so a missing optional icon never blocks install. */
  event.waitUntil(caches.open(CACHE)
    .then((cache) => Promise.allSettled(ASSETS.map((asset) => cache.add(asset))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  if (event.request.headers.has("range")) return; /* never cache partial media */
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(event.request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((c) => c.put(event.request, copy)).catch(() => {});
        }
        return response;
      }).catch(async () => cached || await caches.match("index.html") ||
        new Response("ARJO Tune is offline and this file is not cached yet.",
          { status: 503, headers: { "Content-Type": "text/plain" } }));
      return cached || network;
    })
  );
});
