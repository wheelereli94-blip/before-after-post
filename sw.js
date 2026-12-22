// Offline support. Keeps a copy of the app files so it opens without internet.
// Bump VERSION whenever the list below changes.
const VERSION = 'bapm-v10';

// Paths are relative to this file, so the site works under /before-after-post/ on GitHub Pages.
const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'privacy.html',
  'js/app.js',
  'js/render.js',
  'js/gemini.js',
  'js/logic.js',
  'js/report-link.js',
  'js/by5-link.js',
  'js/config.js',
  'js/track.js',
  'js/errors.js',
  'js/referral.js',
  'js/webhook.js',
  'js/embed.js',
  'js/embed-early.js',
  'js/extras.js',
  'js/onboarding.js',
  'js/keyhelp.js',
  'js/freetries.js',
  'embed.html',
  'llms.txt',
  'sitemap.xml',
  'js/history.js',
  'js/cta.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION)
      .then((cache) => cache.addAll(SHELL.map((p) => new URL(p, self.registration.scope).href)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('bapm-') && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // AI captions: always straight to the network, never cached.
  if (url.hostname === 'generativelanguage.googleapis.com') return;
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  // Network first so updates show up at once; fall back to the saved copy when offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true })
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match(new URL('./', self.registration.scope).href) : undefined))
        .then((hit) => hit || Response.error())),
  );
});
