const CACHE_NAME = 'document-scanner-v21';
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-512.png'];
// 跨網域靜態資源白名單：只快取這些網址（cache-first），其他跨網域請求一律不攔截
const CDN_ASSETS = ['https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.9.0-release.1/dist/opencv.js'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(u => new Request(u, {cache: 'reload'})));                       // 必要：失敗則安裝失敗
    // OpenCV 約 10 MB：預先快取，但失敗（例如網路不穩）不應讓安裝失敗，之後第一次載入時會補快取
    await Promise.allSettled(CDN_ASSETS.map(url => cache.add(new Request(url, {mode: 'cors'}))));
  })());
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('document-scanner-') && key !== CACHE_NAME).map(key => caches.delete(key))))
  );
  self.clients.claim();
});

async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(request, {ignoreVary: true});
  if (hit) return hit;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone()).catch(error => console.warn('Unable to cache asset:', error));
  return response;
}

async function networkFirst(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put(request, response.clone()).catch(error => console.warn('Unable to cache app resource:', error));
    }
    return response;
  } catch (error) {
    const cached = await caches.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') return (await caches.match('./index.html')) || Response.error();
    return Response.error();
  }
}

// 相簿分享進來的照片：先暫存在 Cache，再導回首頁由頁面取出處理
const SHARE_CACHE = 'pocket-scanner-share';   // 名稱不可用 document-scanner- 開頭，否則更新時會被清掉
async function receiveShare(request) {
  let result = 'error';
  try {
    const files = (await request.formData()).getAll('photos').filter(f => typeof f !== 'string');
    await caches.delete(SHARE_CACHE);
    const cache = await caches.open(SHARE_CACHE);
    for (let i = 0; i < files.length; i++)
      await cache.put(`./shared/${i}`, new Response(files[i], {headers: {'Content-Type': files[i].type, 'X-Name': encodeURIComponent(files[i].name)}}));
    if (files.length) result = '1';
  } catch (error) { console.warn('Unable to receive shared files:', error); }
  return Response.redirect(`./?shared=${result}`, 303);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method === 'POST' && new URL(request.url).href === new URL('./share-target', self.registration.scope).href) {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // 模型與推論引擎很大：快取優先。更換檔案時改 ds-assets-v1 名稱
  if (url.origin === self.location.origin && /\/(vendor|models)\//.test(url.pathname))
    event.respondWith(caches.open('ds-assets-v1').then(async c => { const hit = await c.match(request); if (hit) return hit; const res = await fetch(request); if (res.ok) c.put(request, res.clone()); return res; }));
  else if (CDN_ASSETS.includes(url.href)) event.respondWith(cacheFirst(request));
  else if (url.origin === self.location.origin) event.respondWith(networkFirst(request));
});
