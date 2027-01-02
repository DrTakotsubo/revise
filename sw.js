// Keeps the app's own files for use without internet. Raise VERSION with every change to a file, or phones keep the old one.
const VERSION = 'revise-40', FILES = ['./', 'style.css', 'srs.js', 'settings.js', 'app.js', 'motion.js', 'extra.js', 'merge.js', 'more.js', 'busy.js', 'sync.js', 'update.js', 'anki.js', 'revise-widget.js', 'manifest.webmanifest', 'grain.png', 'icon-192.png', 'icon-512.png', 'icon-night.png', 'icon-forest.png', 'icon-rose.png', 'icon-ink.png', 'icon-pulse.png', 'icon-web.png', 'icon-core.png', 'icon-quest.png', 'icon-street.png', 'icon-wall.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('revise-') && x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
