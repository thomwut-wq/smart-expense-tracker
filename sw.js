/*
 * Service worker for Smart Expense Tracker.
 *
 * Strategy: network-first for every same-origin GET. Online users always
 * get the files just deployed; the cache is only the offline fallback.
 * (Cache-first served the previous deploy's files, including config.js,
 * until a second reload.)
 *
 * Bump CACHE when the list of shell files changes; old caches are deleted
 * on activate.
 */
var CACHE = "smart-expense-tracker-v9";
var SHELL = [
  "./",
  "./index.html",
  "./app.js",
  "./parser.js",
  "./txedit.js",
  "./csv.js",
  "./recurring.js",
  "./auth.js",
  "./i18n.js",
  "./theme.js",
  "./tokens.css",
  "./supabase.js",
  "./sync.js",
  "./config.js",
  "./manifest.json",
  "./icon.svg",
  "./favicon.ico",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-maskable-512.png",
  "./apple-touch-icon.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // Tolerate individual failures (offline install, or no config.js in
      // local-only mode).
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

  // Leave cross-origin requests (Tailwind CDN, Supabase) to the browser.
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req).then(function (resp) {
      if (resp && resp.status === 200 && resp.type === "basic") {
        var copy = resp.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
      }
      return resp;
    }).catch(function () {
      // Offline: serve the last copy we saw, falling back to the app shell
      // for page navigations.
      return caches.match(req).then(function (cached) {
        if (cached) return cached;
        if (req.mode === "navigate") return caches.match("./index.html");
        return new Response("Offline", { status: 503, statusText: "Offline" });
      });
    })
  );
});
