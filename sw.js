// Discount Freddy service worker: maakt de site installeerbaar en houdt de
// eigen bestanden achter de hand als je even geen netwerk hebt.
// Alleen eigen bestanden (zelfde origin) worden gecachet: Supabase, Google-login,
// fonts en CDN gaan altijd rechtstreeks naar het netwerk.
const CACHE = "df-v7";
const CORE = [
  "./",
  "index.html",
  "style.css?v=7",
  "config.js?v=7",
  "app.js?v=7",
  "img/hero.jpg",
  "img/icon-192.png",
  "img/icon-512.png",
  "manifest.webmanifest"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase e.d.: nooit cachen

  // Netwerk eerst (altijd de nieuwste promo's en code), cache als terugval.
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: req.mode === "navigate" })
          .then((hit) => hit || (req.mode === "navigate" ? caches.match("index.html") : undefined))
          .then((hit) => hit || Response.error())
      )
  );
});
