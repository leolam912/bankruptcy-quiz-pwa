/* 破產清盤Quiz service worker (v4.7.12)
   Bump CACHE_VERSION on every release so old caches are dropped.

   This file sits beside index.html at the app root, so its default
   scope is the whole app directory (whatever prefix the public link
   is served under) and it controls the main page. All shell URLs
   below are relative to this file.

   Update policy — participants must never be stuck on an old build:
   - Page navigations and every .js / manifest request are
     NETWORK-FIRST: online players always get the latest quiz,
     legislation text and scenario data; the cache is only an
     offline / flaky-network fallback, refreshed on every fetch.
   - Icons and pet images are cache-first (they only change with a
     release, and a release bumps CACHE_VERSION).
   - localStorage is never read, written or cleared here: progress,
     coins, pets, wrong lists, highlights and settings are untouched. */
"use strict";

var CACHE_VERSION = "bo-quiz-v4.7.12";
var SHELL = [
  "./",
  "index.html",
  "assets/manifest.webmanifest",
  "assets/pwa/icon-180.png",
  "assets/pwa/icon-192.png",
  "assets/pwa/icon-512.png",
  "assets/pwa/icon-maskable-192.png",
  "assets/pwa/icon-maskable-512.png",
  "assets/pets/fairy.svg",
  "assets/pets/dragon-1.webp",
  "assets/pets/dragon-2.webp",
  "assets/pets/dragon-3.webp",
  "assets/pets/dragon-4.webp",
  "assets/pets/dragon-5.webp",
  "assets/pets/turtle-1.webp",
  "assets/pets/turtle-2.webp",
  "assets/pets/turtle-3.webp",
  "assets/pets/turtle-4.webp",
  "assets/pets/turtle-5.webp"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_VERSION).then(function (cache) {
      /* Cache each shell file independently: one missing file must
         not fail the whole install. */
      return Promise.all(SHELL.map(function (path) {
        var url = new URL(path, self.location.href).href;
        return fetch(url, { cache: "reload" }).then(function (res) {
          if (res && res.ok) return cache.put(url, res);
        }).catch(function () { /* offline install: filled in later */ });
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key === CACHE_VERSION ? null : caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

function isImage(url) {
  return /\.(png|jpe?g|webp|svg|gif|ico)$/i.test(url.pathname);
}

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  /* Admin reporting is never cached: /api/* and the admin page
     always go to the network so the admin sees fresh data. */
  if (url.pathname.indexOf("/api/") >= 0 || /\/admin\.html$/.test(url.pathname)) return;

  if (isImage(url)) {
    /* Cache-first for artwork; refresh in the background so a
       replaced image still lands without a version bump. */
    event.respondWith(
      caches.match(req).then(function (hit) {
        var network = fetch(req).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE_VERSION).then(function (cache) { cache.put(req, copy); });
          }
          return res;
        }).catch(function () { return hit; });
        return hit || network;
      })
    );
    return;
  }

  /* Network-first for the page, scripts and manifest: fresh quiz /
     legislation whenever online, cached copy only as fallback. */
  event.respondWith(
    fetch(req).then(function (res) {
      if (res && res.ok) {
        /* Clone synchronously, before the page consumes the body. */
        var copy = res.clone();
        var dirCopy = null, idxCopy = null, dir = null, idx = null;
        if (req.mode === "navigate") {
          dir = new URL("./", self.location.href).href;
          idx = new URL("index.html", self.location.href).href;
          if (url.href === dir || url.href === idx) {
            dirCopy = res.clone();
            idxCopy = res.clone();
          }
        }
        caches.open(CACHE_VERSION).then(function (cache) {
          cache.put(req, copy);
          /* Keep the directory URL and index.html in sync so an
             offline home-screen launch finds the shell either way. */
          if (dirCopy) cache.put(dir, dirCopy);
          if (idxCopy) cache.put(idx, idxCopy);
        }).catch(function () { /* caching is best-effort */ });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        if (req.mode === "navigate") {
          return caches.match(new URL("./", self.location.href).href);
        }
        return Response.error();
      });
    })
  );
});
