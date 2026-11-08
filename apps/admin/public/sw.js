/*
 * The admin's service worker. Build files come from the cache; pages come from the
 * network, with the last copy kept so the panel still opens offline. The API is
 * never cached: every read and change goes to the server.
 */
const VERSION = "agenda-admin-v1";
const FILES = `${VERSION}-files`;
const PAGES = `${VERSION}-pages`;

self.addEventListener("install", () => self.skipWaiting());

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
  if (url.pathname.startsWith("/api/")) return;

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

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => keep(PAGES, request, response))
        .catch(() => caches.match(request, { ignoreSearch: true })),
    );
  }
});
