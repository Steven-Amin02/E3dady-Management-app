import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { source, replaceSource } from './load-source.mjs';

const recovery = source('src/lib/authRecovery.ts');
const session = (userId = randomUUID(), sessionId = randomUUID()) => ({
  user: { id: userId }, refresh_token: `refresh-${sessionId}`,
  access_token: `header.${Buffer.from(JSON.stringify({ sub: userId, session_id: sessionId })).toString('base64url')}.signature`,
});

test('stored sessions and URL recovery markers never establish recovery provenance', () => {
  const verifier = recovery.createRecoveryVerification();
  const stored = session();
  verifier.observe('INITIAL_SESSION', stored);
  assert.equal(verifier.current(), null);
  assert.equal(recovery.recoveryLocation('?auth=recovery', '').requested, true);
  assert.equal(verifier.current(), null);
  assert.ok(recovery.recoveryLocation('?auth=recovery', '#error_description=expired').error);
  verifier.observe('PASSWORD_RECOVERY', stored);
  assert.equal(recovery.matchesRecovery(verifier.current(), stored), true);
  verifier.observe('SIGNED_IN', stored); // SDK also emits this when returning to a tab.
  assert.equal(recovery.matchesRecovery(verifier.current(), stored), true);
  verifier.observe('SIGNED_IN', session(stored.user.id)); // A new login is a different session.
  assert.equal(verifier.current(), null);
});

test('recovery proof is invalidated by sign-out or another account and never accepts malformed JWT identity', () => {
  const verifier = recovery.createRecoveryVerification();
  const original = session();
  verifier.observe('PASSWORD_RECOVERY', original);
  verifier.observe('TOKEN_REFRESHED', original);
  assert.ok(verifier.current());
  verifier.observe('SIGNED_OUT', null);
  assert.equal(verifier.current(), null);
  verifier.observe('PASSWORD_RECOVERY', original);
  verifier.observe('SIGNED_IN', session());
  assert.equal(verifier.current(), null);
  verifier.observe('PASSWORD_RECOVERY', { ...original, user: { id: 'different-subject' } });
  assert.equal(verifier.current(), null);
});

Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
globalThis.window = Object.assign(new EventTarget(), {
  setInterval: () => 1,
  history: { replaceState(_state, _title, path) { setLocation(new URL(path, 'https://example.test').href); } },
});
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
globalThis.localStorage = {};
globalThis.BroadcastChannel = class { postMessage() {} close() {} };
function setLocation(href) { window.location = new URL(href); }
setLocation('https://example.test/');

const callbacks = new Set();
let activeSession, initializationError = null, server, scopedBindHook, scopedUpdateHook, sharedSessionGate;
let updates = [], disposed = 0, sharedUpdates = 0;
const sessions = new Map();
const client = {
  auth: {
    onAuthStateChange(callback) { callbacks.add(callback); return { data: { subscription: { unsubscribe: () => callbacks.delete(callback) } } }; },
    async initialize() { return { error: initializationError }; },
    async getSession() {
      const captured = activeSession;
      if (sharedSessionGate) await sharedSessionGate;
      return { data: { session: captured }, error: null };
    },
    async updateUser() { sharedUpdates++; throw new Error('Shared auth client must not update recovery passwords'); },
  },
  channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {},
};
function emit(event, value) {
  activeSession = value;
  if (value) sessions.set(value.access_token, value);
  for (const callback of callbacks) callback(event, value);
}
function scopedClient() {
  let bound;
  return { auth: {
    async setSession(tokens) {
      bound = sessions.get(tokens.access_token);
      await scopedBindHook?.();
      return { data: { session: bound }, error: null };
    },
    async getUser() { return { data: { user: bound?.user }, error: null }; },
    async updateUser(attributes) { await scopedUpdateHook?.(); updates.push({ userId: bound.user.id, password: attributes.password }); return { data: { user: bound.user }, error: null }; },
    async dispose() { disposed++; },
  } };
}
replaceSource('src/lib/supabase.ts', { supabase: client, isSupabaseConfigured: true, createRecoveryClient: scopedClient });
const { emptySnapshot } = source('src/lib/repository.ts');
replaceSource('src/lib/repository.ts', {
  emptySnapshot, requireClient: () => client,
  async fetchSnapshot() { return structuredClone(server); },
  async fetchAttendanceRange() { return []; }, async sendOperation() {},
});
const { createAppStore } = source('src/lib/appStore.ts');

function prepare(value = session(), href = 'https://example.test/?auth=recovery') {
  emit('SIGNED_OUT', null);
  activeSession = value;
  sessions.set(value.access_token, value);
  initializationError = null; scopedBindHook = undefined; scopedUpdateHook = undefined; sharedSessionGate = undefined;
  updates = []; disposed = 0; sharedUpdates = 0;
  setLocation(href);
  server = { ...emptySnapshot(), servants: [{ id: randomUUID(), auth_user_id: value.user.id, role: 'admin', name: 'Synthetic recovery test', phone: '' }] };
  return value;
}
async function until(condition) {
  for (let i = 0; i < 200; i++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 2));
  }
  throw new Error('Recovery state did not settle');
}

test('expired URL initialization cannot authorize changing an existing stored account', async () => {
  prepare();
  initializationError = new Error('Expired recovery callback');
  const store = createAppStore(), stop = store.start();
  try {
    await until(() => store.getSnapshot().status === 'online' && !!store.getSnapshot().recoveryError);
    assert.equal(store.getSnapshot().recoveryUserId, null);
    await assert.rejects(store.getSnapshot().updatePassword('a-strong-password', 'a-strong-password'), /رابط/);
    assert.deepEqual(updates, []);
    assert.equal(sharedUpdates, 0);
  } finally { stop(); }
});

test('a recovery query marker plus a normal signed-in session cannot authorize a password update', async () => {
  prepare();
  const store = createAppStore(), stop = store.start();
  try {
    await until(() => !!store.getSnapshot().recoveryError);
    assert.equal(store.getSnapshot().recoveryUserId, null);
    await assert.rejects(store.getSnapshot().updatePassword('a-strong-password', 'a-strong-password'), /رابط/);
    assert.deepEqual(updates, []);
  } finally { stop(); }
});

test('an unverified recovery marker visibly expires when INITIAL_SESSION races the startup session read', async () => {
  const original = prepare();
  let release;
  sharedSessionGate = new Promise(resolve => { release = resolve; });
  const store = createAppStore(), stop = store.start();
  try {
    await new Promise(resolve => setTimeout(resolve, 2));
    emit('INITIAL_SESSION', original);
    release();
    sharedSessionGate = undefined;
    await until(() => store.getSnapshot().status === 'online' && !!store.getSnapshot().recoveryError);
    assert.equal(store.getSnapshot().passwordRecovery, true);
    assert.equal(store.getSnapshot().recoveryUserId, null);
    assert.equal(store.getSnapshot().recoveryError, recovery.recoveryExpiredMessage);
    await assert.rejects(store.getSnapshot().updatePassword('a-strong-password', 'a-strong-password'), /رابط/);
    assert.deepEqual(updates, []);
  } finally { release?.(); stop(); }
});

test('recovery event arriving before React startup is retained and updates only its scoped session', async () => {
  const original = prepare();
  emit('PASSWORD_RECOVERY', original);
  const store = createAppStore(), stop = store.start();
  try {
    await until(() => store.getSnapshot().status === 'online');
    assert.equal(store.getSnapshot().recoveryUserId, original.user.id);
    await store.getSnapshot().updatePassword('a-strong-password', 'a-strong-password');
    assert.deepEqual(updates, [{ userId: original.user.id, password: 'a-strong-password' }]);
    assert.equal(sharedUpdates, 0);
    assert.equal(disposed, 1);
  } finally { stop(); }
});

test('switching accounts while binding an isolated recovery client prevents password update', async () => {
  const original = prepare();
  emit('PASSWORD_RECOVERY', original);
  const store = createAppStore(), stop = store.start();
  try {
    await until(() => store.getSnapshot().status === 'online');
    scopedBindHook = () => emit('SIGNED_IN', session());
    await assert.rejects(store.getSnapshot().updatePassword('a-strong-password', 'a-strong-password'), /رابط/);
    assert.deepEqual(updates, []);
    assert.equal(disposed, 1);
    assert.equal(store.getSnapshot().recoveryUserId, null);
  } finally { stop(); }
});

test('switching the shared account during an in-flight update cannot change the new account password', async () => {
  const original = prepare();
  emit('PASSWORD_RECOVERY', original);
  const store = createAppStore(), stop = store.start();
  try {
    await until(() => store.getSnapshot().status === 'online');
    const other = session();
    scopedUpdateHook = () => emit('SIGNED_IN', other);
    await assert.rejects(store.getSnapshot().updatePassword('a-strong-password', 'a-strong-password'), /جلسة الدخول تغيّرت/);
    assert.deepEqual(updates, [{ userId: original.user.id, password: 'a-strong-password' }]);
    assert.notEqual(updates[0].userId, other.user.id);
    assert.equal(sharedUpdates, 0);
    assert.equal(disposed, 1);
  } finally { stop(); }
});

test('a late initial session read cannot replace a newer recovery auth event', async () => {
  prepare();
  let release;
  sharedSessionGate = new Promise(resolve => { release = resolve; });
  const store = createAppStore(), stop = store.start();
  try {
    await new Promise(resolve => setTimeout(resolve, 2));
    const recovered = session();
    server.servants[0].auth_user_id = recovered.user.id;
    emit('PASSWORD_RECOVERY', recovered);
    release();
    sharedSessionGate = undefined;
    await until(() => store.getSnapshot().status === 'online');
    assert.equal(store.getSnapshot().userId, recovered.user.id);
    assert.equal(store.getSnapshot().recoveryUserId, recovered.user.id);
    assert.equal(store.getSnapshot().recoveryError, null);
  } finally { release?.(); stop(); }
});
