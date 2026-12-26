// 我的鉤織小屋：離線用的快取
// - 有網路時拿最新版畫面，並存一份；沒網路（或 1.5 秒內連不上）時用存下來的那份。
// - 只清理自己的舊快取（名稱以 ch- 開頭），不會動到「我的材料庫」或其他 APP。
// - 作品資料不在這裡，資料存在 IndexedDB。
var CACHE = 'ch-shell-v1.22.0';
var FILES = ['./index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
var FONTS = 'ch-font-v1', FONT = './huninn.woff2';   // 圓體字比較大，另外存一份，更新 APP 時不用重新下載

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () {
    return caches.open(FONTS).then(function (c) { return c.match(FONT).then(function (r) { return r || c.add(FONT); }); }).catch(function () {});   // 字體沒下載成功也能使用
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return n.indexOf('ch-') === 0 && n !== CACHE && n !== FONTS; })
      .map(function (n) { return caches.delete(n); }));
  }).then(function () { return self.clients.claim(); }));
});

function cached(key) { return caches.open(CACHE).then(function (c) { return c.match(key, { ignoreSearch: true }); }); }
function save(key, res) {
  if (!res || !res.ok) return Promise.resolve();
  var copy = res.clone();
  return caches.open(CACHE).then(function (c) { return c.put(key, copy); }).catch(function () {});
}

self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url), base = new URL('./', self.location.href);
  if (req.method !== 'GET' || url.origin !== base.origin || url.pathname.indexOf(base.pathname) !== 0) return;

  if (url.searchParams.has('v')) return;   // 檢查新版本：一定要去網路拿，也不要存起來
  if (/\/ocr-[a-z0-9]+\.[a-z]+$/.test(url.pathname)) return;   // 圖片辨識工具很大，由畫面自己下載和保存，不放進快取

  if (req.mode === 'navigate') {
    var isApp = url.pathname === base.pathname || url.pathname === base.pathname + 'index.html';
    if (!isApp) return;
    var net = fetch(req, { cache: 'no-store' }).then(function (res) {
      return save('./index.html', res).then(function () { return res; });
    });
    e.waitUntil(net.catch(function () {}));
    e.respondWith(new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { cached('./index.html').then(function (r) { if (r) resolve(r); }); }, 1500);
      net.then(function (res) { clearTimeout(timer); resolve(res); }, function (err) {
        clearTimeout(timer);
        cached('./index.html').then(function (r) { if (r) resolve(r); else reject(err); });
      });
    }));
    return;
  }

  if (/\.woff2$/.test(url.pathname)) {
    e.respondWith(caches.open(FONTS).then(function (c) {
      return c.match(FONT).then(function (hit) { return hit || fetch(FONT).then(function (res) { if (res.ok) c.put(FONT, res.clone()).catch(function () {}); return res; }); });
    }));
    return;
  }

  e.respondWith(cached(req).then(function (hit) {
    var net = fetch(req).then(function (res) { return save(req, res).then(function () { return res; }); });
    if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
    return net;
  }));
});
