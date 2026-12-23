// =========================================================
// Service Worker（PWA インストール対応・ネットワーク優先キャッシュ）
// オンライン時は常に最新を取得し、オフライン時だけキャッシュを使う。
// Spotify API や OAuth コールバックはキャッシュしない。
// =========================================================
const CACHE = 'now-playing-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/api.js',
  './js/auth.js',
  './js/color.js',
  './js/config.js',
  './js/demo.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 外部（Spotify API / 画像 / フォント）や認証コールバックはそのまま通す
  if (url.origin !== self.location.origin || url.searchParams.has('code')) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
