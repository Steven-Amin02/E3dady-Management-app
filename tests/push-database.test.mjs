import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, beforeEach, after, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const base = await readFile(new URL('../supabase/migrations/20261028_security_and_reliability.sql', import.meta.url), 'utf8');
const migration = await readFile(new URL('../supabase/migrations/20261205_daily_push_notifications.sql', import.meta.url), 'utf8');
const ids = { a: '10000000-0000-0000-0000-000000000001', b: '10000000-0000-0000-0000-000000000002', unlinked: '10000000-0000-0000-0000-000000000003' };
const subscription = (suffix = 'one', extra = {}) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${suffix}`, keys: { p256dh: `B${'a'.repeat(86)}`, auth: 'a'.repeat(22) }, ...extra });
let db;
async function as(role, user, action) {
  await db.exec(`SET ROLE ${role}`);
  await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)", [user ?? '']);
  try { return await action(); } finally { await db.exec("RESET ROLE; SELECT set_config('request.jwt.claim.sub','',false)"); }
}
const save = (sub = subscription(), user = ids.a) => as('authenticated', user, () => db.query('SELECT public.save_push_subscription($1)', [sub]));
const claim = (limit = 50) => as('service_role', null, async () => (await db.query('SELECT * FROM public.claim_daily_push($1)', [limit])).rows);
const finish = (row, result) => as('service_role', null, async () => (await db.query('SELECT public.finish_daily_push($1,$2,$3) AS saved', [row.id, row.claim_token, result])).rows[0].saved);
before(async () => {
  db = await PGlite.create();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY,banned_until timestamptz);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA auth TO anon,authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO anon,authenticated;`);
  await db.exec(base);
  for (const id of Object.values(ids)) await db.query('INSERT INTO auth.users(id) VALUES($1)', [id]);
  await db.query("INSERT INTO public.servants(name,phone,role,auth_user_id) VALUES('Synthetic A','','admin',$1),('Synthetic B','','servant',$2)", [ids.a, ids.b]);
  await db.exec(migration);
});
beforeEach(async () => {
  await db.exec('DELETE FROM public.push_subscriptions; UPDATE public.daily_notification_settings SET enabled=true,reminder_hour=0; UPDATE auth.users SET banned_until=NULL');
});
after(async () => { await db?.close(); });

test('anonymous/unlinked accounts cannot enroll or read settings; credentials are not directly readable', async () => {
  await as('anon', null, async () => {
    await assert.rejects(db.query('SELECT public.get_push_settings()'), error => error.code === '42501');
    await assert.rejects(db.query('SELECT * FROM public.push_subscriptions'), error => error.code === '42501');
  });
  await assert.rejects(save(subscription(), ids.unlinked), error => error.code === '42501');
  await as('authenticated', ids.a, async () => {
    await assert.rejects(db.query('SELECT * FROM public.push_subscriptions'), error => error.code === '42501');
    await assert.rejects(db.query('SELECT * FROM public.daily_notification_settings'), error => error.code === '42501');
    await assert.rejects(db.query('SELECT * FROM public.claim_daily_push()'), error => error.code === '42501');
  });
});

test('registration derives its owner from Auth and status/removal are scoped to that owner', async () => {
  const sub = subscription('owned', { auth_user_id: ids.b });
  await save(sub);
  assert.equal((await db.query('SELECT auth_user_id FROM public.push_subscriptions')).rows[0].auth_user_id, ids.a);
  await as('authenticated', ids.b, async () => {
    assert.equal((await db.query('SELECT public.get_push_settings($1) AS cfg', [sub.endpoint])).rows[0].cfg.subscribed, false);
    await db.query('SELECT public.remove_push_subscription($1)', [sub.endpoint]);
  });
  assert.equal((await db.query('SELECT * FROM public.push_subscriptions')).rows.length, 1);
  await as('authenticated', ids.a, async () => {
    assert.equal((await db.query('SELECT public.get_push_settings($1) AS cfg', [sub.endpoint])).rows[0].cfg.subscribed, true);
    await db.query('SELECT public.remove_push_subscription($1)', [sub.endpoint]);
  });
  assert.equal((await db.query('SELECT * FROM public.push_subscriptions')).rows.length, 0);
});

test('explicit enrollment can transfer a shared device to another linked account', async () => {
  const sub = subscription(); await save(sub); await save(sub, ids.b);
  const rows = (await db.query('SELECT * FROM public.push_subscriptions')).rows;
  assert.equal(rows.length, 1); assert.equal(rows[0].auth_user_id, ids.b);
});

test('untrusted URLs, invalid keys, and disabled delivery cannot enroll', async () => {
  for (const endpoint of ['http://fcm.googleapis.com/token', 'https://127.0.0.1/token', 'https://fcm.googleapis.com.evil.test/token', 'https://fcm.googleapis.com:9999/token', 'https://user@fcm.googleapis.com/token', 'https://evil.test/token']) {
    await assert.rejects(save(subscription('bad', { endpoint })), error => error.code === '22023');
  }
  await assert.rejects(save(subscription('bad', { keys: { p256dh: 'bad', auth: 'bad' } })), error => error.code === '22023');
  await db.exec('UPDATE public.daily_notification_settings SET enabled=false');
  await assert.rejects(save(), error => error.code === '55000');
  assert.equal((await claim()).length, 0);
});

test('a linked account can register up to ten devices and update an existing one', async () => {
  for (let i = 0; i < 10; i++) await save(subscription(String(i)));
  await save(subscription('0'));
  await assert.rejects(save(subscription('11')), error => error.code === '54000');
  assert.equal((await db.query('SELECT * FROM public.push_subscriptions')).rows.length, 10);
});

test('batch leases are disjoint and a confirmed delivery is not claimed again that day', async () => {
  await save(subscription('first')); await save(subscription('second'));
  const first = await claim(1), second = await claim(1);
  assert.notEqual(first[0].id, second[0].id);
  assert.equal((await claim()).length, 0);
  assert.equal(await finish(first[0], 'sent'), true);
  assert.equal(await finish(first[0], 'sent'), false);
  assert.equal((await claim()).length, 0);
  const saved = (await db.query('SELECT last_sent_on::text FROM public.push_subscriptions WHERE id=$1', [first[0].id])).rows[0];
  assert.equal(saved.last_sent_on, first[0].notification_date.toISOString().slice(0, 10));
});

test('temporary failures back off and have a daily retry cap that resets next day', async () => {
  await save();
  for (let attempt = 1; attempt <= 5; attempt++) {
    const batch = await claim(); assert.equal(batch.length, 1);
    assert.equal(await finish(batch[0], 'retry'), true);
    assert.equal((await claim()).length, 0);
    assert.equal((await db.query('SELECT attempt_count FROM public.push_subscriptions')).rows[0].attempt_count, attempt);
    await db.exec("UPDATE public.push_subscriptions SET next_attempt_at=now()-interval '1 minute'");
  }
  assert.equal((await claim()).length, 0);
  await db.exec("UPDATE public.push_subscriptions SET attempt_date=(now() AT TIME ZONE 'Africa/Cairo')::date-1");
  assert.equal((await claim()).length, 1);
});

test('expired leases can retry and stale worker receipts cannot change a newer claim', async () => {
  await save(); const first = (await claim())[0];
  await db.exec("UPDATE public.push_subscriptions SET claim_until=now()-interval '1 minute'");
  const second = (await claim())[0]; assert.notEqual(first.claim_token, second.claim_token);
  assert.equal(await finish(first, 'gone'), false);
  assert.equal(await finish(second, 'gone'), true);
  assert.equal((await db.query('SELECT * FROM public.push_subscriptions')).rows.length, 0);
});

test('banned or unlinked accounts and globally paused reminders are excluded from claims', async () => {
  await save(); await db.query("UPDATE auth.users SET banned_until=now()+interval '1 day' WHERE id=$1", [ids.a]);
  assert.equal((await claim()).length, 0);
  await save(subscription('other'), ids.b);
  await db.exec('UPDATE auth.users SET banned_until=NULL; UPDATE public.daily_notification_settings SET enabled=false');
  assert.equal((await claim()).length, 0);
  await db.exec('UPDATE public.daily_notification_settings SET enabled=true');
  await db.query('UPDATE public.servants SET auth_user_id=NULL WHERE auth_user_id=$1', [ids.b]);
  // The remaining linked administrator's pending subscription is eligible again.
  assert.equal((await claim()).length, 1);
});

test('Cairo wall-clock scheduling follows winter/summer offsets and migration reapplication preserves settings and subscriptions', async () => {
  const times = (await db.query("SELECT extract(hour FROM '2026-01-01T16:00:00Z'::timestamptz AT TIME ZONE 'Africa/Cairo') AS winter,extract(hour FROM '2026-07-01T15:00:00Z'::timestamptz AT TIME ZONE 'Africa/Cairo') AS summer")).rows[0];
  assert.equal(Number(times.winter), 18); assert.equal(Number(times.summer), 18);
  await save(); await db.exec('UPDATE public.daily_notification_settings SET reminder_hour=21,enabled=false');
  await db.exec(migration);
  assert.equal((await db.query('SELECT * FROM public.push_subscriptions')).rows.length, 1);
  assert.equal((await db.query('SELECT reminder_hour FROM public.daily_notification_settings')).rows[0].reminder_hour, 21);
  assert.equal((await db.query('SELECT enabled FROM public.daily_notification_settings')).rows[0].enabled, false);
});
