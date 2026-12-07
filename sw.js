const CACHE = 'vestia-v3.1-final';
const ASSETS = [
  './','./index.html','./style.css','./app.js','./theme.js','./manifest.json',
  './engine/js/vestia_engine.js','./engine/js/vestia_weather-geo.js',
  './engine/js/vestia_vision-feedback.js','./engine/js/vestia_optimizer.js',
  './engine/js/vestia_profiles-nlp.js','./engine/js/vestia_pwa.js',
  './engine/js/vestia_learning.js','./engine/js/vestia_generative.js',
  './engine/js/vestia_ml-bridge.js','./engine/js/vestia_onnx-hook.js',
  './engine/js/vestia_vision-embedding.js','./engine/js/vestia_vision-language.js',
  './engine/vestia_sample-wardrobe-test.json'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
