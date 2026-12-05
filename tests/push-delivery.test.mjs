import assert from 'node:assert/strict';
import test from 'node:test';
import { source } from './load-source.mjs';
const { isPushEndpoint, dailyPushPayload, deliverPushBatch } = source('src/lib/pushDelivery.ts');
const row = (id, extra = {}) => ({ id, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: 'B' + 'a'.repeat(86), auth_key: 'a'.repeat(22), claim_token: id, notification_date: '2026-12-05', ...extra });

test('only HTTPS endpoints on supported push providers can receive a server request', () => {
  for (const url of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2.notify.windows.com/a']) assert.equal(isPushEndpoint(url), true);
  for (const url of ['https://127.0.0.1/a', 'http://fcm.googleapis.com/a', 'https://fcm.googleapis.com.evil.test/a', 'https://user@fcm.googleapis.com/a', 'https://fcm.googleapis.com:8080/a', 'https://fcm.googleapis.com/a#bad', 'https://fcm.googleapis.com/']) assert.equal(isPushEndpoint(url), false);
});

test('payload opens daily follow-up with a stable date tag and contains no profile details', () => {
  const payload = JSON.parse(dailyPushPayload('2026-12-05'));
  assert.equal(payload.tag, 'daily-followup-2026-12-05');
  assert.equal(payload.url, '/?tab=followup');
  assert.equal(payload.youth_id, undefined);
  assert.ok(payload.body.includes('افتح التطبيق'));
});

test('success, expired endpoints, temporary provider errors, and rejected receipts stay distinct', async () => {
  const receipts = [];
  const result = await deliverPushBatch(['ok', 'expired', 'missing', 'temporary', 'stale'].map(id => row(id)), async row => {
    if (row.id === 'expired') throw { statusCode: 410 };
    if (row.id === 'missing') throw { statusCode: 404 };
    if (row.id === 'temporary') throw { statusCode: 503 };
  }, async (row, status) => { receipts.push([row.id, status]); return row.id !== 'stale'; });
  assert.deepEqual(result, { claimed: 5, sent: 1, expired: 2, retry: 1, unconfirmed: 1 });
  assert.deepEqual(receipts.sort(), [['expired', 'gone'], ['missing', 'gone'], ['ok', 'sent'], ['stale', 'sent'], ['temporary', 'retry']]);
});

test('invalid stored endpoints and credentials are removed without any outbound request', async () => {
  let sends = 0;
  const result = await deliverPushBatch([row('bad-host', { endpoint: 'https://localhost/secret' }), row('bad-key', { p256dh: 'bad' })], async () => sends++, async (_row, result) => { assert.equal(result, 'gone'); return true; });
  assert.equal(sends, 0); assert.equal(result.expired, 2);
});

test('at most five sends run concurrently and receipt failures do not abandon other devices', async () => {
  let active = 0, max = 0;
  const result = await deliverPushBatch(Array.from({ length: 23 }, (_, i) => row(String(i))), async () => {
    active++; max = Math.max(max, active); await new Promise(resolve => setTimeout(resolve, 2)); active--;
  }, async row => { if (row.id === '0') throw new Error('receipt unavailable'); return true; });
  assert.equal(max, 5); assert.equal(result.sent, 22); assert.equal(result.unconfirmed, 1);
});
