// 成绩洞察 service worker：版本化缓存 + 更新提示
// 发新版时改 CACHE 版本号即可，旧缓存自动清理；localStorage 数据不受影响。
const CACHE = "score-insight-mobile-v2.0.0";
const ASSETS = ["./", "./index.html", "./manifest.json", "./icons/icon-192.png", "./icons/icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  // 不自动 skipWaiting：等用户点「立即更新」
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
  // version.json 永远走网络，保证能查到新版
  if (url.pathname.endsWith("version.json")) { e.respondWith(fetch(e.request)); return; }
  if (e.request.mode === "navigate") {
    // 页面：网络优先，离线回退缓存
    e.respondWith(fetch(e.request).then(r => {
      const copy = r.clone();
      caches.open(CACHE).then(c => c.put("./index.html", copy));
      return r;
    }).catch(() => caches.match("./index.html")));
    return;
  }
  // 静态资源：缓存优先，后台更新
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => hit);
    return hit || net;
  }));
});
