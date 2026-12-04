import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { source, replaceSource } from './load-source.mjs';

const callbacks = new Set();
let activeUser, server, networkError = false, sendCount = 0, snapshotGate;
let sentOperations = [];
let rangeCalls = 0;
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } });
globalThis.window = Object.assign(new EventTarget(), { setInterval: () => 1 });
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
globalThis.localStorage = {};
globalThis.BroadcastChannel = class { postMessage() {} close() {} };
const client = {
  auth: {
    async initialize() { return { error: null }; },
    onAuthStateChange(callback) { callbacks.add(callback); return { data: { subscription: { unsubscribe: () => callbacks.delete(callback) } } }; },
    async getSession() { return { data: { session: { user: { id: activeUser } } }, error: null }; },
    async signOut() { for (const callback of callbacks) callback('SIGNED_OUT', null); return { error: null }; },
  },
  channel() { return { on() { return this; }, subscribe() { return this; } }; }, removeChannel() {},
};
replaceSource('src/lib/supabase.ts', { supabase: client, isSupabaseConfigured: true });
const { serviceDate, precedingFriday } = source('src/lib/serviceDate.ts');
const { addDays } = source('src/lib/serviceDate.ts');
const { offlineStorage } = source('src/lib/offlineStorage.ts');
const { operationKey } = source('src/lib/outbox.ts');
const { emptySnapshot } = source('src/lib/repository.ts');
replaceSource('src/lib/repository.ts', {
  emptySnapshot, requireClient: () => client,
  async fetchSnapshot() { if (!navigator.onLine) throw new Error('offline'); const snapshot = structuredClone(server); if (snapshotGate) await snapshotGate.promise; return snapshot; },
  async fetchSession(date) { return structuredClone(server.attendance.filter(a => a.session_date === date)); },
  async fetchAttendanceRange(start, end) { rangeCalls++; return structuredClone(server.attendance.filter(a => a.session_date >= start && a.session_date <= end)); },
  async sendOperation(op) {
    if (networkError) throw new Error('network interrupted');
    sendCount++;
    sentOperations.push(structuredClone(op));
    for (const change of op.changes ?? []) {
      const index = server.attendance.findIndex(a => a.youth_id === change.youth_id && a.session_date === change.session_date);
      if (change.status === null) { if (index >= 0) server.attendance.splice(index, 1); }
      else {
        const row = { ...change, id: randomUUID(), recorded_by: op.actorId, version: (server.attendance[index]?.version ?? 0) + 1 };
        if (index >= 0) server.attendance[index] = row; else server.attendance.push(row);
      }
    }
  },
});
const { createAppStore } = source('src/lib/appStore.ts');
const date = precedingFriday(serviceDate(), true);
function fixture(userId) {
  const servant = { id: `s-${userId}`, auth_user_id: userId, role: 'admin', name: 'Synthetic', phone: '' };
  return { ...emptySnapshot(), servants: [servant], youth: ['a', 'b'].map(id => ({ id, name: id, phone: '', school_year: '1st Prep', notes: '', assigned_servant_id: servant.id })),
    tasks: [{ id: 'task', servant_id: servant.id, youth_id: 'a', task_date: serviceDate(), completed_at: null }] };
}
async function until(condition) {
  for (let i = 0; i < 200; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 2)); }
  throw new Error('Store did not reach expected state');
}
async function start(userId = randomUUID()) {
  activeUser = userId; navigator.onLine = true; server = fixture(userId); networkError = false; sendCount = 0; sentOperations = []; snapshotGate = undefined; rangeCalls = 0;
  const store = createAppStore(), stop = store.start();
  await until(() => store.getSnapshot().status === 'online');
  await new Promise(resolve => setTimeout(resolve, 10));
  return { store, stop, userId };
}
test('authenticated empty state never falls back to a bundled directory', async () => {
  const { store, stop } = await start();
  try { server.youth = []; server.tasks = []; await store.getSnapshot().refresh(); assert.deepEqual(store.getSnapshot().youth, []); }
  finally { stop(); }
});
test('remote updates cannot overwrite a saved draft or change its base version', async () => {
  const { store, stop } = await start();
  try {
    await store.getSnapshot().editAttendance(date, { a: 'present' });
    server.attendance = [{ id: 'remote', youth_id: 'b', session_date: date, status: 'absent', version: 1 }];
    await store.getSnapshot().refresh();
    assert.equal(store.getSnapshot().attendanceDrafts[date].a.status, 'present');
    assert.equal(store.getSnapshot().attendanceDrafts[date].a.expected_version, null);
  } finally { stop(); }
});
test('offline save survives a new store instance and replays on reconnect', async () => {
  const { store, stop, userId } = await start();
  let secondStop;
  try {
    await store.getSnapshot().editAttendance(date, { a: 'present' });
    navigator.onLine = false;
    const result = await store.getSnapshot().saveAttendance(date);
    assert.equal(result.cloudSynced, false);
    assert.equal(store.getSnapshot().pendingOperations.length, 1);
    assert.equal(store.getSnapshot().attendance[0].pending, true);
    const second = createAppStore(); secondStop = second.start();
    await until(() => second.getSnapshot().status === 'offline');
    assert.equal(second.getSnapshot().userId, userId);
    assert.equal(second.getSnapshot().pendingOperations.length, 1);
    assert.equal(second.getSnapshot().attendance[0].status, 'present');
    navigator.onLine = true;
    await second.getSnapshot().retrySync();
    assert.equal(second.getSnapshot().pendingOperations.length, 0);
    assert.equal(server.attendance[0].status, 'present');
    assert.equal(sendCount, 1);
  } finally { stop(); secondStop?.(); navigator.onLine = true; }
});
test('two tabs persist edits without losing each other draft entries', async () => {
  const { store, stop } = await start();
  const other = createAppStore(), otherStop = other.start();
  try {
    await until(() => other.getSnapshot().status === 'online');
    await Promise.all([store.getSnapshot().editAttendance(date, { a: 'present' }), other.getSnapshot().editAttendance(date, { b: 'absent' })]);
    navigator.onLine = false;
    await store.getSnapshot().saveAttendance(date);
    const operation = store.getSnapshot().pendingOperations[0];
    assert.equal(operation.changes.length, 2);
    assert.deepEqual(new Set(operation.changes.map(c => c.youth_id)), new Set(['a', 'b']));
  } finally { stop(); otherStop(); navigator.onLine = true; }
});
test('a rejected or interrupted request remains pending and is not reported as cloud synced', async () => {
  const { store, stop } = await start();
  try {
    networkError = true;
    await store.getSnapshot().editAttendance(date, { a: 'absent' });
    const result = await store.getSnapshot().saveAttendance(date);
    assert.equal(result.cloudSynced, false);
    assert.equal(store.getSnapshot().pendingOperations.length, 1);
    assert.equal(server.attendance.length, 0);
    await assert.rejects(store.getSnapshot().signOut(), /./);
  } finally { stop(); }
});
test('opening historical attendance during a refresh cannot lose the loaded history window', async () => {
  const { store, stop } = await start();
  let release;
  try {
    snapshotGate = { promise: new Promise(resolve => { release = resolve; }) };
    const refreshing = store.getSnapshot().refresh();
    const history = store.getSnapshot().ensureSession('2025-09-05');
    await new Promise(resolve => setTimeout(resolve, 2));
    assert.equal(rangeCalls, 0);
    server.attendance.push({ id: 'historical', youth_id: 'a', session_date: '2025-09-05', status: 'present', version: 1 });
    snapshotGate = undefined; release();
    await refreshing; await history;
    assert.equal(store.getSnapshot().attendance.find(a => a.id === 'historical')?.status, 'present');
    assert.ok(store.getSnapshot().loadedSessionDates.includes('2025-09-05'));
  } finally { release?.(); stop(); }
});

test('discarding selected draft changes preserves other members and other session drafts durably', async () => {
  const { store, stop, userId } = await start();
  const otherDate = addDays(date, -7);
  try {
    await store.getSnapshot().editAttendance(date, { a: 'present', b: 'excused' });
    await store.getSnapshot().editAttendance(otherDate, { a: 'absent' });
    const before = structuredClone(store.getSnapshot().attendanceDrafts);
    await store.getSnapshot().discardDraftChanges(date, ['a', 'missing-id']);
    const after = store.getSnapshot().attendanceDrafts;
    assert.equal(after[date].a, undefined);
    assert.deepEqual(after[date].b, before[date].b);
    assert.deepEqual(after[otherDate], before[otherDate]);
    assert.deepEqual(await offlineStorage.get(`${userId}/drafts`), after);
    await store.getSnapshot().refresh();
    assert.deepEqual(store.getSnapshot().attendanceDrafts, after);
    assert.equal(sendCount, 0);
  } finally { stop(); }
});

test('contact logging reports a durable offline queue separately from a confirmed cloud save', async () => {
  const { store, stop, userId } = await start();
  try {
    navigator.onLine = false;
    const queued = await store.getSnapshot().markYouthContacted('a', 'whatsapp', 'Synthetic note', 'unreachable');
    assert.deepEqual(queued, { cloudSynced: false });
    const pending = store.getSnapshot().pendingOperations[0];
    assert.equal(pending.kind, 'contact');
    assert.equal(pending.youthId, 'a');
    assert.equal(pending.method, 'whatsapp');
    assert.equal(pending.notes, 'Synthetic note');
    assert.equal(pending.outcome, 'unreachable');
    assert.equal(pending.userId, userId);
    assert.equal(pending.actorId, `s-${userId}`);
    assert.deepEqual(await offlineStorage.get(operationKey(pending)), pending);
    assert.equal(sendCount, 0);
    await assert.rejects(store.getSnapshot().markYouthContacted('a'), /ينتظر المزامنة/);
    assert.equal(store.getSnapshot().pendingOperations.length, 1);

    navigator.onLine = true;
    await store.getSnapshot().retrySync();
    assert.equal(await offlineStorage.get(operationKey(pending)), undefined);
    assert.equal(store.getSnapshot().pendingOperations.length, 0);
    assert.equal(sentOperations[0].id, pending.id);

    const confirmed = await store.getSnapshot().markYouthContacted('b', 'call', 'Synthetic call', 'encouraged_attending');
    assert.deepEqual(confirmed, { cloudSynced: true });
    assert.equal(sentOperations.at(-1).youthId, 'b');
    assert.equal(sentOperations.at(-1).method, 'call');
    assert.equal(sentOperations.at(-1).notes, 'Synthetic call');
    assert.equal(store.getSnapshot().pendingOperations.length, 0);
    assert.equal(sendCount, 2);
  } finally { stop(); navigator.onLine = true; }
});

test('interrupted contact requests remain pending rather than claiming cloud confirmation', async () => {
  const { store, stop, userId } = await start();
  try {
    networkError = true;
    const result = await store.getSnapshot().markYouthContacted('a', 'whatsapp', '', 'exams_study');
    assert.deepEqual(result, { cloudSynced: false });
    const pending = store.getSnapshot().pendingOperations[0];
    assert.equal(pending.kind, 'contact');
    assert.equal(pending.error, 'network interrupted');
    assert.equal(pending.blocked, false);
    assert.equal((await offlineStorage.list(`${userId}/outbox/`)).length, 1);
    assert.equal(sendCount, 0);
  } finally { stop(); }
});

function blockedAttendance(userId, changes) {
  return { id: randomUUID(), userId, actorId: `s-${userId}`, queuedAt: new Date().toISOString(),
    kind: 'attendance', changes, auditCategory: 'clerical_correction', auditNotes: 'Synthetic correction',
    blocked: true, error: 'Synthetic version conflict' };
}

test('reviewing blocked attendance preserves original intent, conflict versions and unrelated drafts', async () => {
  const { store, stop, userId } = await start();
  const otherDate = addDays(date, -7);
  try {
    await store.getSnapshot().editAttendance(date, { b: 'excused' });
    await store.getSnapshot().editAttendance(otherDate, { a: 'present' });
    const before = structuredClone(store.getSnapshot().attendanceDrafts);
    const operation = blockedAttendance(userId, [
      { youth_id: 'a', session_date: date, status: null, expected_version: 1 },
      { youth_id: 'b', session_date: date, status: 'absent', expected_version: null },
    ]);
    await offlineStorage.set(operationKey(operation), operation);
    server.attendance = [{ id: 'newer-a', youth_id: 'a', session_date: date, status: 'absent', version: 3 }];
    await store.getSnapshot().refresh();
    assert.equal(store.getSnapshot().pendingOperations.length, 1);

    assert.equal(await store.getSnapshot().reviewAttendanceOperation(operation.id), date);
    const reviewed = store.getSnapshot().attendanceDrafts;
    assert.equal(reviewed[date].a.status, null);
    assert.equal(reviewed[date].a.expected_version, 1);
    assert.equal(reviewed[date].a.base_status, 'absent');
    assert.deepEqual(reviewed[date].b, before[date].b);
    assert.deepEqual(reviewed[otherDate], before[otherDate]);
    assert.deepEqual(await offlineStorage.get(`${userId}/drafts`), reviewed);
    assert.equal(await offlineStorage.get(operationKey(operation)), undefined);
    assert.equal(store.getSnapshot().pendingOperations.length, 0);
    assert.equal(server.attendance[0].status, 'absent');
    assert.equal(server.attendance[0].version, 3);
    assert.equal(sendCount, 0);
    await assert.rejects(store.getSnapshot().saveAttendance(date), /تعارض/);
    assert.deepEqual(store.getSnapshot().attendanceDrafts, reviewed);
  } finally { stop(); }
});

test('reviewing blocked attendance keeps its durable operation when draft persistence fails', async () => {
  const { store, stop, userId } = await start();
  const originalMutate = offlineStorage.mutate;
  try {
    await store.getSnapshot().editAttendance(date, { b: 'excused' });
    const before = structuredClone(store.getSnapshot().attendanceDrafts);
    const operation = blockedAttendance(userId, [{ youth_id: 'a', session_date: date, status: 'present', expected_version: null }]);
    await offlineStorage.set(operationKey(operation), operation);
    await store.getSnapshot().refresh();
    offlineStorage.mutate = async (key, transform) => {
      if (key === `${userId}/drafts`) throw new Error('Synthetic storage quota failure');
      return originalMutate(key, transform);
    };
    await assert.rejects(store.getSnapshot().reviewAttendanceOperation(operation.id), /Synthetic storage quota failure/);
    assert.deepEqual(await offlineStorage.get(operationKey(operation)), operation);
    assert.deepEqual(store.getSnapshot().attendanceDrafts, before);
    assert.deepEqual(await offlineStorage.get(`${userId}/drafts`), before);
    assert.equal(store.getSnapshot().pendingOperations[0].id, operation.id);
    assert.equal(sendCount, 0);
  } finally { offlineStorage.mutate = originalMutate; stop(); }
});

test('blocked attendance review persists its draft before deleting the operation and can retry deletion', async () => {
  const { store, stop, userId } = await start();
  const originalRemove = offlineStorage.remove;
  try {
    const operation = blockedAttendance(userId, [{ youth_id: 'a', session_date: date, status: 'excused', expected_version: null }]);
    await offlineStorage.set(operationKey(operation), operation);
    await store.getSnapshot().refresh();
    let removeAttempted = false;
    offlineStorage.remove = async key => {
      if (key === operationKey(operation)) {
        removeAttempted = true;
        assert.equal((await offlineStorage.get(`${userId}/drafts`))[date].a.status, 'excused');
        throw new Error('Synthetic deletion interruption');
      }
      return originalRemove(key);
    };
    await assert.rejects(store.getSnapshot().reviewAttendanceOperation(operation.id), /Synthetic deletion interruption/);
    assert.equal(removeAttempted, true);
    assert.deepEqual(await offlineStorage.get(operationKey(operation)), operation);
    const persisted = structuredClone(await offlineStorage.get(`${userId}/drafts`));
    offlineStorage.remove = originalRemove;
    await store.getSnapshot().reviewAttendanceOperation(operation.id);
    assert.deepEqual(await offlineStorage.get(`${userId}/drafts`), persisted);
    assert.equal(await offlineStorage.get(operationKey(operation)), undefined);
    assert.equal(store.getSnapshot().pendingOperations.length, 0);
    assert.equal(sendCount, 0);
  } finally { offlineStorage.remove = originalRemove; stop(); }
});

test('servant deletion blockers count actual history and require another linked administrator', async () => {
  const { store, stop, userId } = await start();
  try {
    const currentId = `s-${userId}`;
    server.servants.push({ id: 'historical', name: 'Historical servant', role: 'servant', auth_user_id: null, phone: '' },
      { id: 'unlinked-admin', name: 'Directory admin', role: 'admin', auth_user_id: null, phone: '' });
    server.followUpLogs = [{ id: 'log-a', servant_id: 'historical' }, { id: 'log-b', servant_id: 'historical' }, { id: 'log-c', servant_id: currentId }];
    server.tasks.push({ id: 'old-task', servant_id: 'historical', youth_id: 'a', task_date: addDays(serviceDate(), -1), completed_at: '2026-01-01T00:00:00Z' });
    await store.getSnapshot().refresh();
    assert.deepEqual(store.getSnapshot().getServantDeletionBlockers('historical'), { followUps: 2, tasks: 1, isCurrentUser: false, lastAdmin: false });
    assert.deepEqual(store.getSnapshot().getServantDeletionBlockers(currentId), { followUps: 1, tasks: 1, isCurrentUser: true, lastAdmin: true });
    assert.deepEqual(store.getSnapshot().getServantDeletionBlockers('missing'), { followUps: 0, tasks: 0, isCurrentUser: false, lastAdmin: false });
    await assert.rejects(store.getSnapshot().deleteServant(currentId), /لا يمكنك حذف/);
    await assert.rejects(store.getSnapshot().deleteServant('historical'), /سجل افتقاد/);

    server.servants.push({ id: 'linked-admin', name: 'Other admin', role: 'admin', auth_user_id: 'other-auth-user', phone: '' });
    await store.getSnapshot().refresh();
    assert.equal(store.getSnapshot().getServantDeletionBlockers(currentId).lastAdmin, false);
  } finally { stop(); }
});

test('restoring archived youth enforces admin authorization before accessing the database', async () => {
  const { store, stop } = await start();
  const originalFrom = client.from;
  try {
    server.servants[0].role = 'servant';
    server.youth[0].left_on = addDays(serviceDate(), -1);
    await store.getSnapshot().refresh();
    let databaseCalls = 0;
    client.from = () => { databaseCalls++; throw new Error('Unexpected database write'); };
    await assert.rejects(store.getSnapshot().restoreYouth('a'), /لمسؤول الخدمة فقط/);
    assert.equal(databaseCalls, 0);
    assert.equal(server.youth[0].left_on, addDays(serviceDate(), -1));

    server.servants[0].role = 'admin';
    await store.getSnapshot().refresh();
    const writes = [];
    client.from = table => ({ update: values => ({ eq: (column, id) => ({ select: () => ({ single: async () => {
      writes.push({ table, values, column, id });
      server.youth = server.youth.map(member => member.id === id ? { ...member, ...values } : member);
      return { data: server.youth.find(member => member.id === id), error: null };
    } }) }) }) });
    await store.getSnapshot().restoreYouth('a');
    assert.deepEqual(writes, [{ table: 'youth', values: { left_on: null }, column: 'id', id: 'a' }]);
    assert.equal(store.getSnapshot().youth.find(member => member.id === 'a').left_on, null);
  } finally { client.from = originalFrom; stop(); }
});

test('youth mutations save birthdates, preserve an omitted date and distinguish explicit clearing', async () => {
  const { store, stop } = await start();
  const originalFrom = client.from;
  try {
    server.youth[0].birth_date = '2012-02-29';
    await store.getSnapshot().refresh();
    const writes = [];
    client.from = table => ({
      update: value => ({ eq: (column, id) => ({ select: () => ({ single: async () => {
        writes.push({ table, kind: 'update', value: { ...value }, column, id });
        const definedValues = Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
        server.youth = server.youth.map(member => member.id === id ? { ...member, ...definedValues } : member);
        return { data: server.youth.find(member => member.id === id), error: null };
      } }) }) }),
      insert: value => ({ select: () => ({ single: async () => {
        writes.push({ table, kind: 'insert', value: { ...value } });
        const added = { ...value, id: randomUUID(), created_at: new Date().toISOString() };
        server.youth.push(added);
        return { data: added, error: null };
      } }) }),
    });
    await store.getSnapshot().updateYouth('a', { name: ' Renamed fixture ' });
    assert.equal(writes[0].value.name, 'Renamed fixture');
    assert.equal(Object.hasOwn(writes[0].value, 'birth_date'), false);
    assert.equal(store.getSnapshot().youth.find(member => member.id === 'a').birth_date, '2012-02-29');

    await store.getSnapshot().updateYouth('a', { birth_date: '2013-04-15' });
    assert.equal(writes[1].value.birth_date, '2013-04-15');
    assert.equal(store.getSnapshot().youth.find(member => member.id === 'a').birth_date, '2013-04-15');
    await store.getSnapshot().updateYouth('a', { birth_date: undefined, notes: 'Date remains unchanged' });
    assert.equal(Object.hasOwn(writes[2].value, 'birth_date'), false);
    assert.equal(store.getSnapshot().youth.find(member => member.id === 'a').birth_date, '2013-04-15');
    await store.getSnapshot().updateYouth('a', { birth_date: null });
    assert.equal(writes[3].value.birth_date, null);
    assert.equal(store.getSnapshot().youth.find(member => member.id === 'a').birth_date, null);

    const profile = { name: ' Added fixture ', phone: '', school_year: '1st Prep', assigned_servant_id: null, notes: '' };
    const withDate = await store.getSnapshot().addYouth({ ...profile, birth_date: '2014-05-20' });
    assert.equal(withDate.birth_date, '2014-05-20');
    assert.equal(writes[4].value.birth_date, '2014-05-20');
    assert.equal(writes[4].value.name, 'Added fixture');
    const withoutDate = await store.getSnapshot().addYouth(profile);
    assert.equal(withoutDate.birth_date, null);
    assert.equal(writes[5].value.birth_date, null);
    assert.ok(writes.every(write => write.table === 'youth'));
  } finally { client.from = originalFrom; stop(); }
});
