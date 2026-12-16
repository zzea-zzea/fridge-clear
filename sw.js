'use strict';
const CACHE = 'fridge-clear-shell-v2-4';
const SHELL = ['./','./index.html','./app.js?v=cards-4','./data.js','./style.css','./v2.css?v=cards-4','./manifest.webmanifest','./images/app-icon.svg','./images/ingredient-placeholder.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys =>
  Promise.all(keys.filter(k => k.startsWith('fridge-clear-shell-') && k !== CACHE).map(k => caches.delete(k)))
).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const {request} = e, url = new URL(request.url), scope = self.registration.scope;
  if (request.method !== 'GET' || !SHELL.some(p => new URL(p,scope).href === url.href)) return;
  e.respondWith(fetch(request, {cache:'no-cache'}).then(response => {
    if (response.ok) { const copy = response.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(request,copy)).catch(() => {})); }
    return response;
  }).catch(() => caches.match(request).then(cached => cached || Response.error())));
});
