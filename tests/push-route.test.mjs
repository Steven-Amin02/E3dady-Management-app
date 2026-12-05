import assert from 'node:assert/strict';
import { createECDH } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
import { beforeEach, after, test } from 'node:test';
import { replaceSource, source } from './load-source.mjs';

const require = createRequire(import.meta.url);
const keys = createECDH('prime256v1'); keys.generateKeys();
let calls, databaseFailure;
const subscription = { id: 'synthetic', endpoint: 'https://fcm.googleapis.com/fcm/send/synthetic', p256dh: keys.getPublicKey().toString('base64url'), auth_key: 'a'.repeat(22), claim_token: 'claim', notification_date: '2026-12-05' };
replaceSource('node_modules/server-only/index.js', {});
replaceSource(path.relative(process.cwd(), require.resolve('@supabase/supabase-js')), { createClient: () => {
  calls.push('client');
  return { rpc: async name => {
    calls.push(name);
    if (databaseFailure) return { data: null, error: new Error('PRIVATE_DATABASE_CREDENTIAL_DETAIL') };
    return { data: name === 'claim_daily_push' ? [subscription] : true, error: null };
  } };
} });
replaceSource(path.relative(process.cwd(), require.resolve('web-push')), {
  setVapidDetails: () => {}, sendNotification: async (_subscription, payload) => { calls.push(['send', JSON.parse(payload)]); },
});
const { POST } = source('src/app/api/notifications/daily/route.ts');
const variables = ['CRON_SECRET', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'];
const previous = Object.fromEntries(variables.map(name => [name, process.env[name]]));
beforeEach(() => {
  calls = []; databaseFailure = false;
  Object.assign(process.env, { CRON_SECRET: 's'.repeat(64), NEXT_PUBLIC_SUPABASE_URL: 'https://supabase.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-service-key', NEXT_PUBLIC_VAPID_PUBLIC_KEY: keys.getPublicKey().toString('base64url'), VAPID_PRIVATE_KEY: keys.getPrivateKey().toString('base64url'), VAPID_SUBJECT: 'mailto:admin@example.test' });
});
after(() => { for (const name of variables) { if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name]; } });
const request = token => new Request('https://app.invalid/api/notifications/daily', { method: 'POST', headers: token ? { authorization: `Bearer ${token}` } : {} });

test('unauthorized requests fail before database access or notification delivery', async () => {
  for (const token of [undefined, 'wrong', 'x'.repeat(64)]) {
    const response = await POST(request(token)); assert.equal(response.status, 401);
  }
  assert.equal(calls.length, 0);
});

test('unconfigured or mismatched deployment credentials fail before consuming delivery attempts', async () => {
  delete process.env.VAPID_PRIVATE_KEY;
  assert.equal((await POST(request(process.env.CRON_SECRET))).status, 503);
  assert.equal(calls.length, 0);
  const other = createECDH('prime256v1'); other.generateKeys();
  process.env.VAPID_PRIVATE_KEY = other.getPrivateKey().toString('base64url');
  assert.equal((await POST(request(process.env.CRON_SECRET))).status, 503);
  assert.equal(calls.length, 0);
});

test('an authorized scheduler sends the claimed batch and stores each receipt without returning credentials', async () => {
  const response = await POST(request(process.env.CRON_SECRET));
  assert.equal(response.status, 200); assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.deepEqual(body, { claimed: 1, sent: 1, expired: 0, retry: 0, unconfirmed: 0 });
  assert.ok(calls.includes('finish_daily_push'));
  assert.equal(calls.find(item => Array.isArray(item))[1].url, '/?tab=followup');
  assert.ok(!JSON.stringify(body).includes(subscription.endpoint));
});

test('database failures return a generic retryable status without provider or credential details', async () => {
  databaseFailure = true;
  const response = await POST(request(process.env.CRON_SECRET));
  assert.equal(response.status, 503);
  assert.ok(!(await response.text()).includes('PRIVATE_DATABASE'));
  assert.ok(!calls.some(item => Array.isArray(item)));
});
