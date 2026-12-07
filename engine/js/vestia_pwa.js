/**
 * Vestia v4.5 - PWA & Accessibility
 * Registra service worker per offline mode.
 */

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then(reg => console.log('SW registrato', reg))
      .catch(err => console.error('SW error', err));
  });
}
