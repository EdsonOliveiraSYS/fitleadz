const cacheName = 'fitleadz-shell-v3';
const shell = ['./','index.html','captacao.html','admin.html','login-glass.css','zentryxfit.svg','privacidade.html','obrigado.html','style.css','config.js','core.js','app.js','admin.js','export.js','vendor/qrcode.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('fitleadz-shell-') && key !== cacheName).map(key => caches.delete(key)))));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (event.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const local = url.pathname.slice(scope.pathname.length) || './';
  if (!shell.includes(local)) return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.open(cacheName)).match(new URL(local, scope).href)));
});
