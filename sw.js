// 我的鉤織小屋：離線用的快取
// - 有網路時拿最新版畫面，並存一份；沒網路（或 4 秒內連不上）時用存下來的那份。
// - 只清理自己的舊快取（名稱以 ch- 開頭），不會動到「我的材料庫」或其他 APP。
// - 作品資料不在這裡，資料存在 IndexedDB。
var CACHE = 'ch-shell-v1.0.0';
var FILES = ['./index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (names) {
    return Promise.all(names.filter(function (n) { return n.indexOf('ch-') === 0 && n !== CACHE; })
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

  if (req.mode === 'navigate') {
    var isApp = url.pathname === base.pathname || url.pathname === base.pathname + 'index.html';
    if (!isApp) return;
    var net = fetch(req, { cache: 'no-store' }).then(function (res) {
      return save('./index.html', res).then(function () { return res; });
    });
    e.waitUntil(net.catch(function () {}));
    e.respondWith(new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { cached('./index.html').then(function (r) { if (r) resolve(r); }); }, 4000);
      net.then(function (res) { clearTimeout(timer); resolve(res); }, function (err) {
        clearTimeout(timer);
        cached('./index.html').then(function (r) { if (r) resolve(r); else reject(err); });
      });
    }));
    return;
  }

  e.respondWith(cached(req).then(function (hit) {
    var net = fetch(req).then(function (res) { return save(req, res).then(function () { return res; }); });
    if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
    return net;
  }));
});
