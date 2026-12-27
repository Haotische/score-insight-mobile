// 成绩洞察手机版 service worker：版本化缓存 + 更新提示。
// localStorage / IndexedDB 数据与程序缓存分离，更新不清数据。
const CACHE = "score-insight-mobile-v3.0.5";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/apple-style.css",
  "./assets/app.css",
  "./assets/mobile.css",
  "./assets/source-data.js",
  "./assets/bridge.js",
  "./assets/liquid-glass.js",
  "./assets/charts.js",
  "./assets/app.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
});
self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener("message", e => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (url.pathname.endsWith("version.json")) {
    e.respondWith(fetch(e.request));
    return;
  }
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put("./index.html", copy));
      return r;
    }).catch(() => caches.match("./index.html")));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(r => {
      if (r.ok) {
        const copy = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
      }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
