import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
const worker = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
function harness() {
  const origin = 'https://e3dady.test', handlers = new Map(), stores = new Map();
  const notifications = [], actions = [];
  let windows = [];
  let version = 'one', online = true, chunkFailure = false;
  const key = request => new URL(typeof request === 'string' ? request : request.url, origin).href;
  const fetchMock = async request => {
    if (!online) throw new Error('offline');
    const url = key(request);
    if (url.endsWith('/precache-manifest.json')) return Response.json({ version, assets: [`/_next/static/${version}.js`] });
    if (chunkFailure && url.endsWith('/two.js')) throw new Error('chunk unavailable');
    return new Response(url.endsWith('/') ? `shell-${version}` : `chunk-${version}`);
  };
  const caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const items = stores.get(name);
      return {
        async match(request) { return items.get(key(request))?.clone(); },
        async put(request, response) { items.set(key(request), response.clone()); },
        async add(request) { const response = await fetchMock(request); if (!response.ok) throw new Error('bad response'); items.set(key(request), response); },
      };
    },
    async match(request) { for (const items of stores.values()) if (items.has(key(request))) return items.get(key(request)).clone(); },
    async keys() { return [...stores.keys()]; }, async delete(name) { return stores.delete(name); },
  };
  const BrowserRequest = class { constructor(url) { this.url = new URL(url, origin).href; } };
  vm.runInNewContext(worker, { self: { location: { origin }, addEventListener: (name, handler) => handlers.set(name, handler), skipWaiting: async () => {},
    registration: { showNotification: async (title, options) => { notifications.push({ title, options }); } },
    clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async url => { actions.push(['open', url]); } } },
    fetch: fetchMock, caches, Request: BrowserRequest, Response, URL, Set, Promise, Error });
  async function dispatch(name, request, extra = {}) {
    const waits = []; let response;
    handlers.get(name)({ request, ...extra, waitUntil: promise => waits.push(promise), respondWith: promise => { response = promise; } });
    const result = response ? await response : undefined;
    await Promise.all(waits);
    return result;
  }
  return { dispatch, stores, notifications, actions, setWindows: value => { windows = value; }, setVersion: value => { version = value; }, setOnline: value => { online = value; }, failChunk: value => { chunkFailure = value; },
    navigate: () => dispatch('fetch', { url: origin + '/', method: 'GET', mode: 'navigate' }) };
}
test('service worker serves fresh navigation online and a complete cached build offline', async () => {
  const app = harness();
  await app.dispatch('install');
  assert.equal(await (await app.navigate()).text(), 'shell-one');
  app.setOnline(false);
  assert.equal(await (await app.navigate()).text(), 'shell-one');
});
test('an incomplete deployment cannot replace the last complete offline shell', async () => {
  const app = harness(); await app.dispatch('install');
  app.setVersion('two'); app.failChunk(true);
  assert.equal(await (await app.navigate()).text(), 'shell-two');
  app.setOnline(false);
  assert.equal(await (await app.navigate()).text(), 'shell-one');
  app.setOnline(true); app.failChunk(false); await app.navigate();
  app.setOnline(false);
  assert.equal(await (await app.navigate()).text(), 'shell-two');
});
test('private API and cross-origin requests are never cached by the worker', async () => {
  const app = harness(); await app.dispatch('install');
  assert.equal(await app.dispatch('fetch', { url: 'https://e3dady.test/rest/v1/youth', method: 'GET', mode: 'cors' }), undefined);
  assert.equal(await app.dispatch('fetch', { url: 'https://supabase.test/rest/v1/youth', method: 'GET', mode: 'cors' }), undefined);
  assert.equal(await app.dispatch('fetch', { url: 'https://e3dady.test/api/notifications/daily', method: 'POST', mode: 'cors' }), undefined);
});

test('a background push displays an Arabic reminder with its stable daily tag', async () => {
  const app = harness();
  await app.dispatch('push', undefined, { data: { json: () => ({ title: 'افتقاد اليوم', body: 'افتح التطبيق', tag: 'daily-followup-2026-12-05', url: '/?tab=followup' }) } });
  assert.equal(app.notifications.length, 1);
  assert.equal(app.notifications[0].options.tag, 'daily-followup-2026-12-05');
  assert.equal(app.notifications[0].options.renotify, false);
  assert.equal(app.notifications[0].options.dir, 'rtl');
  assert.equal(app.notifications[0].options.data.url, 'https://e3dady.test/?tab=followup');
});

test('malformed payloads and external notification links fall back safely', async () => {
  const app = harness();
  await app.dispatch('push', undefined, { data: { json: () => { throw new Error('Invalid JSON'); } } });
  assert.ok(app.notifications[0].title.includes('افتقاد'));
  await app.dispatch('push', undefined, { data: { json: () => ({ url: 'https://evil.test/', tag: 'other' }) } });
  assert.equal(app.notifications[1].options.data.url, 'https://e3dady.test/?tab=followup');
  assert.equal(app.notifications[1].options.tag, 'daily-followup');
});

test('notification clicks open follow-up or reuse the existing app without leaving its origin', async () => {
  const app = harness();
  let closed = 0;
  await app.dispatch('notificationclick', undefined, { notification: { close: () => closed++, data: { url: 'https://evil.test/' } } });
  assert.deepEqual(app.actions, [['open', 'https://e3dady.test/?tab=followup']]);
  const existing = { url: 'https://e3dady.test/?tab=youth', focus: async () => { app.actions.push(['focus']); return existing; }, navigate: async url => app.actions.push(['navigate', url]) };
  app.setWindows([existing]);
  await app.dispatch('notificationclick', undefined, { notification: { close: () => closed++, data: { url: '/?tab=followup' } } });
  assert.equal(closed, 2);
  assert.deepEqual(app.actions.slice(-2), [['focus'], ['navigate', 'https://e3dady.test/?tab=followup']]);
});
