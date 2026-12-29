/* 破產清盤Quiz service worker (v5.8.2)
   Bump CACHE_VERSION on every release so old caches are dropped.

   This file sits beside index.html at the app root, so its default
   scope is the whole app directory (whatever prefix the public link
   is served under) and it controls the main page. All shell URLs
   below are relative to this file.

   Update policy — participants must never be stuck on an old build:
   - Page navigations and every .js / manifest request are
     STALE-WHILE-REVALIDATE (v4.7.21): the cached copy opens
     instantly, the network copy refreshes the cache in the
     background, and the page shows an update toast when a new
     worker takes over. First visit (no cache) goes to network.
   - Icons and pet images are cache-first (they only change with a
     release, and a release bumps CACHE_VERSION).
   - localStorage is never read, written or cleared here: progress,
     coins, pets, wrong lists, highlights and settings are untouched. */
"use strict";

var CACHE_VERSION = "bo-quiz-v5.8.2";
var SHELL = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "assets/pwa/icon-180.png",
  "assets/pwa/icon-192.png",
  "assets/pwa/icon-512.png",
  "assets/pwa/icon-maskable-192.png",
  "assets/pwa/icon-maskable-512.png",
  "assets/data-cap32.js","assets/law-bilingual.js","assets/law-bilingual-32.js","assets/law-plain.js","assets/law-plain-32.js","assets/scenario-extra.js","assets/scenario-cap32.js",
  "assets/battle2d/pet-fairy-1.webp",
  "assets/battle2d/pet-fairy-2.webp",
  "assets/battle2d/pet-fairy-3.webp",
  "assets/battle2d/pet-fairy-4.webp",
  "assets/battle2d/pet-fairy-5.webp",
  "assets/battle2d/pet-dragon-1.webp",
  "assets/battle2d/pet-dragon-2.webp",
  "assets/battle2d/pet-dragon-3.webp",
  "assets/battle2d/pet-dragon-4.webp",
  "assets/battle2d/pet-dragon-5.webp",
  "assets/battle2d/pet-turtle-1.webp",
  "assets/battle2d/pet-turtle-2.webp",
  "assets/battle2d/pet-turtle-3.webp",
  "assets/battle2d/pet-turtle-4.webp",
  "assets/battle2d/pet-turtle-5.webp",
  "assets/battle2d/pet-fairy-branch-atk.webp",
  "assets/battle2d/pet-fairy-branch-def.webp",
  "assets/battle2d/pet-fairy-branch-heal.webp",
  "assets/battle2d/pet-dragon-branch-atk.webp",
  "assets/battle2d/pet-dragon-branch-def.webp",
  "assets/battle2d/pet-dragon-branch-heal.webp",
  "assets/battle2d/pet-turtle-branch-atk.webp",
  "assets/battle2d/pet-turtle-branch-def.webp",
  "assets/battle2d/pet-turtle-branch-heal.webp",
  "assets/battle2d/pet-deer-1.webp",
  "assets/battle2d/pet-deer-2.webp",
  "assets/battle2d/pet-deer-3.webp",
  "assets/battle2d/pet-deer-4.webp",
  "assets/battle2d/pet-deer-5.webp",
  "assets/battle2d/pet-deer-branch-atk.webp",
  "assets/battle2d/pet-deer-branch-def.webp",
  "assets/battle2d/pet-deer-branch-heal.webp",
  "assets/battle2d/pet-phoenix-1.webp",
  "assets/battle2d/pet-phoenix-2.webp",
  "assets/battle2d/pet-phoenix-3.webp",
  "assets/battle2d/pet-phoenix-4.webp",
  "assets/battle2d/pet-phoenix-5.webp",
  "assets/battle2d/pet-phoenix-branch-atk.webp",
  "assets/battle2d/pet-phoenix-branch-def.webp",
  "assets/battle2d/pet-phoenix-branch-heal.webp",
  "assets/battle2d/pet-octopus-1.webp",
  "assets/battle2d/pet-octopus-2.webp",
  "assets/battle2d/pet-octopus-3.webp",
  "assets/battle2d/pet-octopus-4.webp",
  "assets/battle2d/pet-octopus-5.webp",
  "assets/battle2d/pet-octopus-branch-atk.webp",
  "assets/battle2d/pet-octopus-branch-def.webp",
  "assets/battle2d/pet-octopus-branch-heal.webp"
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
    }).then(function(){return caches.open(CACHE_VERSION).then(function(cache){return cache.keys().then(function(keys){
      var imgs=keys.filter(function(r){return isImage(new URL(r.url));});
      if(imgs.length>140)return Promise.all(imgs.slice(0,imgs.length-140).map(function(r){return cache.delete(r);}));
    });}).catch(function(){});}).then(function () { return self.clients.claim(); })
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

  /* Stale-while-revalidate for the page, scripts and manifest:
     instant repeat launches from cache, fresh copy fetched in the
     background for next time (update toast prompts a reload). */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) {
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
            if (dirCopy) cache.put(dir, dirCopy);
            if (idxCopy) cache.put(idx, idxCopy);
          }).catch(function () { /* caching is best-effort */ });
        }
        return res;
      }).catch(function () {
        if (hit) return hit;
        if (req.mode === "navigate") {
          return caches.match(new URL("./", self.location.href).href);
        }
        return Response.error();
      });
      return hit || network;
    })
  );
});
