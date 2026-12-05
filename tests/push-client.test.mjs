import assert from 'node:assert/strict';
import { createECDH } from 'node:crypto';
import { beforeEach, after, test } from 'node:test';
import { replaceSource, source } from './load-source.mjs';
const keys = createECDH('prime256v1'); keys.generateKeys();
const publicKey = keys.getPublicKey().toString('base64url');
const initialNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const oldWindow = globalThis.window, oldNotification = globalThis.Notification, oldKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
let calls, current, rpcFailure, saveFailure, permission, registration;
const makeSubscription = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic', options: { applicationServerKey: keys.getPublicKey() },
  toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic', keys: { auth: 'a'.repeat(22), p256dh: publicKey } }),
  unsubscribe: async () => { calls.push('unsubscribe'); current = null; return true; } });
replaceSource('src/lib/supabase.ts', { supabase: { rpc: async (name, args) => {
  calls.push(name);
  if (rpcFailure || (name === 'save_push_subscription' && saveFailure)) return { data: null, error: { code: 'failure', message: 'Private database message' } };
  if (name === 'get_push_settings') return { data: { available: true, hour: 18, subscribed: Boolean(args.p_endpoint) }, error: null };
  return { data: null, error: null };
} } });
const push = source('src/lib/pushNotifications.ts');
beforeEach(() => {
  calls = []; current = null; rpcFailure = false; saveFailure = false; permission = 'granted';
  registration = { active: {}, pushManager: {
    getSubscription: async () => current,
    subscribe: async () => { calls.push('subscribe'); current = makeSubscription(); return current; },
  }, showNotification: async () => { calls.push('show'); } };
  globalThis.window = { isSecureContext: true, PushManager: {}, Notification: {}, matchMedia: () => ({ matches: false }) };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Synthetic browser', platform: 'Windows', maxTouchPoints: 0, serviceWorker: { getRegistration: async () => { calls.push('registration'); return registration; } } } });
  globalThis.Notification = { permission: 'granted', requestPermission: async () => { calls.push('permission'); globalThis.Notification.permission = permission; return permission; } };
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = publicKey;
});
after(() => {
  if (initialNavigator) Object.defineProperty(globalThis, 'navigator', initialNavigator); else delete globalThis.navigator;
  if (oldWindow === undefined) delete globalThis.window; else globalThis.window = oldWindow;
  if (oldNotification === undefined) delete globalThis.Notification; else globalThis.Notification = oldNotification;
  if (oldKey === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY; else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = oldKey;
});

test('permission is requested in the button gesture before subscription and server registration', async () => {
  await push.enableDailyPush();
  assert.equal(calls[0], 'permission');
  assert.ok(calls.indexOf('subscribe') < calls.indexOf('save_push_subscription'));
  assert.equal((await push.getDailyPushSettings()).subscribed, true);
});

test('reading status never enrolls a device or requests browser permission', async () => {
  current = makeSubscription();
  const settings = await push.getDailyPushSettings();
  assert.equal(settings.hour, 18);
  assert.ok(!calls.includes('permission')); assert.ok(!calls.includes('save_push_subscription'));
});

test('denied permission and missing deployment keys do not create a subscription', async () => {
  permission = 'denied';
  await assert.rejects(push.enableDailyPush(), /لم يُسمح/);
  assert.ok(!calls.includes('subscribe'));
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = '';
  calls = [];
  await assert.rejects(push.enableDailyPush(), /غير جاهزة/);
  assert.equal(calls.length, 0);
});

test('iOS requires a Home Screen installation before permission is requested', async () => {
  navigator.userAgent = 'iPhone';
  assert.equal(push.pushCapabilities().needsInstall, true);
  await assert.rejects(push.enableDailyPush(), /للشاشة الرئيسية/);
  assert.equal(calls.length, 0);
});

test('a failed enrollment rolls back a new browser subscription without exposing database errors', async () => {
  saveFailure = true;
  await assert.rejects(push.enableDailyPush(), error => error.message.includes('غير جاهزة') && !error.message.includes('Private'));
  assert.equal(current, null); assert.ok(calls.includes('unsubscribe'));
});

test('a failed transfer does not silently unsubscribe a pre-existing device', async () => {
  current = makeSubscription(); saveFailure = true;
  await assert.rejects(push.enableDailyPush());
  assert.ok(current); assert.ok(!calls.includes('unsubscribe'));
});

test('local opt-out still stops device delivery when server removal fails', async () => {
  current = makeSubscription(); rpcFailure = true;
  await assert.rejects(push.disableDailyPush(), /أُوقفت إشعارات/);
  assert.equal(current, null); assert.ok(calls.includes('remove_push_subscription'));
});

test('a missing active worker fails promptly instead of waiting indefinitely for serviceWorker.ready', async () => {
  registration.active = null;
  await assert.rejects(push.enableDailyPush(), /يكتمل تحميل/);
  assert.ok(!calls.includes('subscribe'));
});

test('the device test uses the service worker and does not enroll or send another daily push', async () => {
  await push.testDeviceNotification();
  assert.ok(calls.includes('show')); assert.ok(!calls.includes('save_push_subscription'));
});
