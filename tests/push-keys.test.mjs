import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createECDH } from 'node:crypto';
import test from 'node:test';
import { prepareNotificationConfig } from '../scripts/notification-keys.mjs';
const value = (content, name) => content.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1]?.trim();

test('a copied env example receives valid fresh keys instead of keeping placeholders', async () => {
  const template = await readFile(new URL('../.env.example', import.meta.url), 'utf8');
  const { content, changed } = prepareNotificationConfig(template);
  assert.equal(changed, true);
  const pair = createECDH('prime256v1'); pair.setPrivateKey(Buffer.from(value(content, 'VAPID_PRIVATE_KEY'), 'base64url'));
  assert.equal(pair.getPublicKey().toString('base64url'), value(content, 'NEXT_PUBLIC_VAPID_PUBLIC_KEY'));
  assert.ok(value(content, 'CRON_SECRET').length >= 32);
  assert.ok(content.includes('SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key'));
});

test('rerunning key setup preserves the existing pair, cron secret, and unrelated configuration', () => {
  const first = prepareNotificationConfig('NEXT_PUBLIC_SUPABASE_URL=https://supabase.invalid\n');
  const second = prepareNotificationConfig(first.content);
  assert.equal(second.changed, false);
  assert.equal(second.content, first.content);
});

test('partial or mismatched existing keys fail rather than silently rotating active subscriptions', () => {
  const first = prepareNotificationConfig('').content;
  const second = prepareNotificationConfig('').content;
  assert.throws(() => prepareNotificationConfig(first.replace(/^VAPID_PRIVATE_KEY=.*\n?/m, '')), /Both VAPID keys/);
  assert.throws(() => prepareNotificationConfig(first.replace(/^VAPID_PRIVATE_KEY=.*$/m, `VAPID_PRIVATE_KEY=${value(second, 'VAPID_PRIVATE_KEY')}`)), /do not match/);
});
