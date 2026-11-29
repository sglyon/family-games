// Game Night's service worker: makes the app installable, opens fast, keeps narration and
// rules pictures on the phone, and shows "your turn" pushes while the page is asleep.
// build.mjs stamps __BUILD__ with a hash of the client, so every deploy is a new worker.
//
// It never stands between the room and the phones: WebSockets and the room API go straight
// to the network, and the app shell is network-first so a deploy shows up on the next load.
/* eslint-env serviceworker */
const VERSION = "__BUILD__";
const SHELL = `fg-shell-${VERSION}`;
const MEDIA = "fg-media-v1"; // narration mp3s, rules pictures, fonts: kept across deploys
const MEDIA_MAX = 400;
const SHELL_URLS = ["/", "/app.js", "/style.css", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/badge-96.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_URLS.map((u) => new Request(u, { cache: "reload" })))).catch(() => {}));
  // the first install takes over at once; later ones wait for the page's "Refresh" tap
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith("fg-shell-") && k !== SHELL) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "skip-waiting") self.skipWaiting();
});

// ---------- fetch ----------

const trim = async (cache) => {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MEDIA_MAX))) await cache.delete(k);
};

/** Cache first: for URLs whose content never changes (the voice URL carries the words). */
const cacheFirst = async (req) => {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) {
    await cache.put(req, res.clone());
    void trim(cache);
  }
  return res;
};

/** Stale while revalidate: show what we have, fetch a fresh copy for next time. */
const staleWhileRevalidate = async (req, event) => {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(req);
  const fresh = fetch(req).then(async (res) => {
    if (res.ok || res.type === "opaque") await cache.put(req, res.clone());
    return res;
  });
  if (hit) {
    event.waitUntil(fresh.catch(() => {}));
    return hit;
  }
  return fresh;
};

/** Network first, falling back to this version's shell (every page is the same HTML). */
const networkFirst = async (req, fallback) => {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(SHELL)).put(fallback ?? req, res.clone());
    return res;
  } catch (err) {
    const hit = await caches.match(fallback ?? req, { cacheName: SHELL });
    if (hit) return hit;
    throw err;
  }
};

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin !== self.location.origin) {
    if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") event.respondWith(staleWhileRevalidate(req, event));
    return;
  }
  const p = url.pathname;
  // live room traffic is never cached
  if (p.startsWith("/ws/") || p.startsWith("/api/rooms") || p.startsWith("/api/push") || p === "/sw.js") return;
  if (p.startsWith("/api/voice/") || /\.mp3$/.test(p)) return event.respondWith(cacheFirst(req));
  if (/\.(jpg|png|svg)$/.test(p)) return event.respondWith(staleWhileRevalidate(req, event));
  if (req.mode === "navigate") return event.respondWith(networkFirst(req, "/"));
  if (p === "/app.js" || p === "/style.css" || p === "/manifest.webmanifest") return event.respondWith(networkFirst(req));
});

// ---------- push ----------

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  // Safari drops a subscription that gets pushes without notifications, so always show one
  event.waitUntil(
    self.registration.showNotification(d.title || "Game Night", {
      body: d.body || "Your turn!",
      tag: d.tag || "game-night",
      renotify: true,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      vibrate: [120, 60, 120],
      data: { url: d.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin);
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const same = wins.find((w) => new URL(w.url).pathname === target.pathname) || wins[0];
      if (same) {
        await same.focus();
        if (new URL(same.url).pathname !== target.pathname && "navigate" in same) await same.navigate(target.href);
        return;
      }
      await self.clients.openWindow(target.href);
    })(),
  );
});
