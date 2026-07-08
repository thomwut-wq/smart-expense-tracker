/*
 * Service worker for Smart Expense Tracker.
 *
 * Strategy: cache-first for the app shell (static files), network-first for
 * everything else. The app is fully client-side and stores data in
 * LocalStorage, so once the shell is cached it works offline indefinitely.
 */
var CACHE = "smart-expense-tracker-v1";
var SHELL = [
  "./",
  "./index.html",
  "./app.js",
  "./parser.js",
  "./auth.js",
  "./i18n.js",
  "./theme.js",
  "./manifest.json",
  "./icon.svg"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // Use addAll but tolerate individual failures (e.g. offline install).
      return Promise.all(
        SHELL.map(function (url) {
          return cache.add(url).catch(function () { /* ignore */ });
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE; })
          .map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  // Never cache the Tailwind CDN or cross-origin requests — let them go to
  // the network (the app still works offline without them because Tailwind
  // is only used for styling; the markup degrades gracefully).
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Cache-first for same-origin GETs.
  event.respondWith(
    caches.match(req).then(function (cached) {
      if (cached) {
        // Refresh cache in the background.
        fetch(req).then(function (resp) {
          if (resp && resp.status === 200) {
            caches.open(CACHE).then(function (cache) { cache.put(req, resp); });
          }
        }).catch(function () { /* offline — keep cached version */ });
        return cached;
      }
      // Not in cache — try network, then cache the response.
      return fetch(req).then(function (resp) {
        if (!resp || resp.status !== 200 || resp.type === "opaque") return resp;
        var copy = resp.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        return resp;
      }).catch(function () {
        // Offline and not cached — for navigation requests, fall back to
        // index.html so the app shell still loads.
        if (req.mode === "navigate") {
          return caches.match("./index.html");
        }
        return new Response("Offline", { status: 503, statusText: "Offline" });
      });
    })
  );
});
