/*
 * The public site's service worker. Build files never change, so they come from the
 * cache. The page and the agenda come from the network, and the last copy is kept,
 * so without a connection the site still opens with the agenda it last saw.
 */
const VERSION = "agenda-v1";
const FILES = `${VERSION}-files`;
const PAGES = `${VERSION}-pages`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((cache) => cache.add("/")));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !key.startsWith(VERSION))
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const keep = (cacheName, request, response) => {
  if (response.ok) {
    const copy = response.clone();
    caches.open(cacheName).then((cache) => cache.put(request, copy));
  }
  return response;
};

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      caches
        .match(request)
        .then(
          (hit) =>
            hit || fetch(request).then((response) => keep(FILES, request, response)),
        ),
    );
    return;
  }

  if (request.mode === "navigate" || url.pathname === "/api/agenda") {
    event.respondWith(
      fetch(request)
        .then((response) => keep(PAGES, request, response))
        .catch(() =>
          caches
            .match(request, { ignoreSearch: true })
            .then((hit) => hit || caches.match("/")),
        ),
    );
  }
});
