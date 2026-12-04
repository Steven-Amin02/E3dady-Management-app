import assert from 'node:assert/strict';
import test from 'node:test';
import { source } from './load-source.mjs';
const { createNavigationController } = source('src/lib/navigationGuard.ts');

function browser({ nativeIndex = false, urls = ['https://app.test/?tab=followup'] } = {}) {
  const routerState = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: { segment: 'root' }, other: 'keep' };
  const entries = urls.map(url => ({ url, state: { ...routerState } }));
  let index = entries.length - 1;
  let pop, external;
  const unload = new Set();
  const pending = [];
  const answers = [];
  const prompts = [];
  function traverse(delta) {
    index += delta;
    assert.ok(index >= 0 && index < entries.length, 'history traversal stays within the stack');
    let stopped = false;
    pop?.({ stopImmediatePropagation() { stopped = true; } });
    return stopped;
  }
  const host = {
    url: () => entries[index].url,
    state: () => entries[index].state,
    entryIndex: () => nativeIndex ? index : null,
    replace(url, state) { entries[index] = { url, state }; },
    push(url, state) { entries.splice(index + 1); entries.push({ url, state }); index++; },
    go(delta) { pending.push(delta); },
    confirm(message) { prompts.push(message); return answers.shift() ?? false; },
    onPopState(listener) { pop = listener; return () => { pop = undefined; }; },
    onExternalNavigation(listener) { external = listener; return () => { external = undefined; }; },
    onBeforeUnload(listener) { unload.add(listener); return () => unload.delete(listener); },
  };
  return {
    host, entries, answers, prompts, unload, routerState, traverse,
    index: () => index,
    flush() { while (pending.length) traverse(pending.shift()); },
    external() { external?.(); },
  };
}

test('cancelled Back asks once for many URL subscribers and restores position without adding history', () => {
  const page = browser();
  const navigation = createNavigationController(page.host);
  navigation.navigate('/?tab=youth', 'push');
  navigation.navigate('/?tab=schedule', 'push');
  let updates = 0;
  for (let i = 0; i < 12; i++) navigation.subscribe(() => updates++);
  navigation.guard('Unsaved form');
  assert.equal(page.traverse(-1), true, 'router propagation is blocked for the vetoed pop');
  assert.equal(navigation.search(), '?tab=schedule', 'consumers keep the accepted URL while restoring');
  assert.equal(updates, 0);
  page.flush();
  assert.equal(page.host.url(), 'https://app.test/?tab=schedule');
  assert.equal(page.index(), 2);
  assert.equal(page.entries.length, 3);
  assert.equal(page.prompts.length, 1);
  assert.equal(updates, 0);
  assert.equal(page.host.state().__NA, true);
  assert.deepEqual(page.host.state().__PRIVATE_NEXTJS_INTERNALS_TREE, page.routerState.__PRIVATE_NEXTJS_INTERNALS_TREE);
});

test('cancelled Forward restores the earlier position and an accepted Back notifies consumers', () => {
  const page = browser();
  const navigation = createNavigationController(page.host);
  navigation.navigate('/?tab=youth', 'push');
  navigation.navigate('/?tab=schedule', 'push');
  page.traverse(-1);
  const removeGuard = navigation.guard('Unsaved form');
  let updates = 0;
  navigation.subscribe(() => updates++);
  page.traverse(1);
  page.flush();
  assert.equal(navigation.search(), '?tab=youth');
  assert.equal(page.index(), 1);
  assert.equal(page.entries.length, 3);
  assert.equal(page.prompts.length, 1);
  assert.equal(updates, 0);
  removeGuard();
  page.traverse(-1);
  assert.equal(navigation.search(), '?tab=followup');
  assert.equal(updates, 1);
});

test('one synchronous multi-query navigation receives one decision and preserves Next history fields', async () => {
  const page = browser();
  const navigation = createNavigationController(page.host);
  navigation.guard('Unsaved form');
  assert.equal(navigation.navigate('/?youthId=one'), false);
  assert.equal(navigation.navigate('/?tab=youth', 'push'), false);
  assert.equal(page.prompts.length, 1);
  assert.equal(page.entries.length, 1);
  await Promise.resolve();
  page.answers.push(true);
  assert.equal(navigation.navigate('/?youthId=one'), true);
  assert.equal(navigation.navigate('/?youthId=one&tab=youth', 'push'), true);
  assert.equal(page.prompts.length, 2);
  assert.equal(page.entries.length, 2);
  assert.equal(page.host.state().other, 'keep');
  assert.equal(page.host.state().__NA, true);
});

test('beforeunload is installed once only while protected forms exist and is removed after cleanup', () => {
  const page = browser();
  const navigation = createNavigationController(page.host);
  const removeFirst = navigation.guard('Unsaved first');
  const removeSecond = navigation.guard('Unsaved second');
  assert.equal(page.unload.size, 1);
  let prevented = 0;
  const event = { preventDefault() { prevented++; }, returnValue: '' };
  [...page.unload][0](event);
  assert.equal(prevented, 1);
  assert.equal(event.returnValue, 'Unsaved first');
  removeFirst();
  assert.equal(page.unload.size, 1);
  removeSecond();
  assert.equal(page.unload.size, 0);
});

test('native entry indices restore an uninstrumented older entry without overwriting or adding entries', () => {
  const page = browser({ nativeIndex: true, urls: ['https://app.test/?tab=followup', 'https://app.test/?tab=youth'] });
  const navigation = createNavigationController(page.host);
  navigation.guard('Unsaved form');
  page.traverse(-1);
  page.flush();
  assert.equal(page.index(), 1);
  assert.equal(page.entries.length, 2);
  assert.equal(page.entries[0].url, 'https://app.test/?tab=followup');
  assert.equal(navigation.search(), '?tab=youth');
});

test('external auth URL cleanup remains visible without losing unrelated state fields', () => {
  const page = browser({ urls: ['https://app.test/?tab=youth&code=secret'] });
  const navigation = createNavigationController(page.host);
  page.host.replace('https://app.test/?tab=youth', page.host.state());
  page.external();
  assert.equal(navigation.search(), '?tab=youth');
  assert.equal(page.host.state().other, 'keep');
});
