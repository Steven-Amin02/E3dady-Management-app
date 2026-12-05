import { createECDH, randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { generateVAPIDKeys } from 'web-push';

export function prepareNotificationConfig(original) {
  let content = original;
  let changed = false;
  const value = name => content.match(new RegExp(`^${name}\\s*=\\s*(.*)$`, 'm'))?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  const configured = value => value && !/^your[-_]/i.test(value);
  const put = (name, value) => {
    const pattern = new RegExp(`^${name}\\s*=.*$`, 'gm');
    content = pattern.test(content) ? content.replace(pattern, `${name}=${value}`) : `${content.trimEnd()}\n${name}=${value}\n`;
    changed = true;
  };
  const existingPublic = configured(value('NEXT_PUBLIC_VAPID_PUBLIC_KEY')) ? value('NEXT_PUBLIC_VAPID_PUBLIC_KEY') : '';
  const existingPrivate = configured(value('VAPID_PRIVATE_KEY')) ? value('VAPID_PRIVATE_KEY') : '';
  if (Boolean(existingPublic) !== Boolean(existingPrivate)) throw new Error('Both VAPID keys must be present together. Restore the existing key pair before continuing; keys were not changed.');
  if (existingPublic) {
    const pair = createECDH('prime256v1');
    try { pair.setPrivateKey(Buffer.from(existingPrivate, 'base64url')); }
    catch { throw new Error('The existing VAPID private key is invalid. Restore the original pair; keys were not changed.'); }
    if (!pair.getPublicKey().equals(Buffer.from(existingPublic, 'base64url'))) throw new Error('The existing VAPID keys do not match. Restore the original pair; keys were not changed.');
  } else {
    const keys = generateVAPIDKeys();
    put('NEXT_PUBLIC_VAPID_PUBLIC_KEY', keys.publicKey); put('VAPID_PRIVATE_KEY', keys.privateKey);
  }
  const secret = value('CRON_SECRET');
  if (!configured(secret)) put('CRON_SECRET', randomBytes(32).toString('hex'));
  else if (secret.length < 32) throw new Error('The existing CRON_SECRET must have at least 32 characters; no keys were changed.');
  return { content, changed };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const target = new URL('../.env.local', import.meta.url);
  let existing = '';
  try { existing = await readFile(target, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const { content, changed } = prepareNotificationConfig(existing);
  if (changed) await writeFile(target, content, { mode: 0o600 });
  console.log(changed ? 'Notification keys saved in .env.local. No secret values were printed.' : 'Existing notification keys kept. No keys were rotated.');
  console.log('Copy the named values directly into Vercel environment settings, then configure VAPID_SUBJECT and SUPABASE_SERVICE_ROLE_KEY.');
}
