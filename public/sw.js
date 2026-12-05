/* Only the public application shell is cached here. Private records live in account-scoped IndexedDB. */
const SHELL_CACHE = 'e3dady-shell-v4';
const STATIC_PREFIX = 'e3dady-static-v4-';
const POINTER = '/__e3dady_shell_version';
let warming;
async function cachedShell() {
  const pointer = await (await caches.open(SHELL_CACHE)).match(POINTER);
  if (!pointer) return Response.error();
  return (await (await caches.open(STATIC_PREFIX + await pointer.text())).match('/')) || Response.error();
}
function warmShell() {
  if (warming) return warming;
  warming = (async () => {
    const response = await fetch('/precache-manifest.json', { cache: 'no-store' });
    if (!response.ok) throw new Error('Build manifest unavailable');
    const manifest = await response.json();
    if (typeof manifest.version !== 'string' || !Array.isArray(manifest.assets)) throw new Error('Invalid build manifest');
    const metadata = await caches.open(SHELL_CACHE);
    const oldPointer = await metadata.match(POINTER);
    const previous = oldPointer ? await oldPointer.text() : '';
    const cache = await caches.open(STATIC_PREFIX + manifest.version);
    await Promise.all(manifest.assets.map(async asset => {
      if (typeof asset !== 'string' || !asset.startsWith('/') || asset.startsWith('//')) throw new Error('Invalid asset path');
      if (!await cache.match(asset)) await cache.add(new Request(asset, { cache: 'reload' }));
    }));
    const home = await fetch('/', { cache: 'no-store' });
    if (!home.ok) throw new Error('Application shell unavailable');
    await cache.put('/', home);
    // Publish the offline shell only after all its versioned chunks are durable.
    await metadata.put(POINTER, new Response(manifest.version));
    const keep = new Set([SHELL_CACHE, STATIC_PREFIX + manifest.version, STATIC_PREFIX + previous]);
    await Promise.all((await caches.keys()).filter(key => key.startsWith('e3dady-') && !keep.has(key)).map(key => caches.delete(key)));
  })().finally(() => { warming = undefined; });
  return warming;
}
self.addEventListener('install', event => {
  event.waitUntil(warmShell().then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
function notificationTarget(value) {
  try {
    const url = new URL(typeof value === 'string' ? value : '/?tab=followup', self.location.origin);
    if (url.origin === self.location.origin && url.pathname === '/') return url.href;
  } catch { /* Malformed or external links fall back to the application's follow-up page. */ }
  return self.location.origin + '/?tab=followup';
}
self.addEventListener('push', event => {
  let payload = {};
  try { const value = event.data?.json(); if (value && typeof value === 'object') payload = value; } catch { /* Use the safe default reminder. */ }
  const title = typeof payload.title === 'string' ? payload.title.slice(0, 100) : 'افتقاد اليوم 💙';
  const body = typeof payload.body === 'string' ? payload.body.slice(0, 300) : 'افتح التطبيق للاطمئنان على مخدوميك وتسجيل متابعة اليوم.';
  const tag = typeof payload.tag === 'string' && /^daily-followup-\d{4}-\d{2}-\d{2}$/.test(payload.tag) ? payload.tag : 'daily-followup';
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icons/icon-192x192.png', badge: '/icons/icon-192x192.png',
    dir: 'rtl', lang: 'ar', tag, renotify: false, data: { url: notificationTarget(payload.url) } }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = notificationTarget(event.notification.data?.url);
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const existing = list.find(client => 'focus' in client && new URL(client.url).origin === self.location.origin);
    if (existing) {
      return existing.focus().then(() => existing.navigate(target));
    }
    return self.clients.openWindow(target);
  }));
});
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.waitUntil(warmShell().catch(() => {}));
    event.respondWith(fetch(request).catch(cachedShell));
  } else if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(caches.match(request).then(cached => cached || fetch(request)));
  }
});
