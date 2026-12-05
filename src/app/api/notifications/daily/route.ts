import 'server-only';
import { createECDH, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import * as webpush from 'web-push';
import type { Database } from '@/types/supabase';
import { deliverPushBatch } from '@/lib/pushDelivery';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret.length < 32) return Response.json({ error: 'Daily reminders are not configured.' }, { status: 503 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get('authorization') ?? '');
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  if (!url || !serviceKey || !publicKey || !privateKey || !subject) return Response.json({ error: 'Daily reminders are not configured.' }, { status: 503 });

  try {
    // Validate deployment credentials before claiming deliveries or consuming retry attempts.
    webpush.setVapidDetails(subject, publicKey, privateKey);
    const keyPair = createECDH('prime256v1');
    keyPair.setPrivateKey(Buffer.from(privateKey, 'base64url'));
    if (!keyPair.getPublicKey().equals(Buffer.from(publicKey, 'base64url'))) throw new Error('Invalid VAPID key pair');
    const client = createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await client.rpc('claim_daily_push', { p_limit: 50 });
    if (error) throw error;
    const stats = await deliverPushBatch(data ?? [], (row, payload) => webpush.sendNotification({
      endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth_key },
    }, payload, { TTL: 3600, timeout: 5000, urgency: 'normal', vapidDetails: { subject, publicKey, privateKey } }), async (row, result) => {
      const { data: saved, error: saveError } = await client.rpc('finish_daily_push', { p_id: row.id, p_token: row.claim_token, p_result: result });
      if (saveError) throw saveError;
      return saved;
    });
    // Only counts leave this endpoint; subscriptions, names, and provider errors stay private.
    return Response.json(stats, { status: stats.unconfirmed ? 503 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Daily reminders could not be processed.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
