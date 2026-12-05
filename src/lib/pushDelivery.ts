export interface PushDelivery {
  id: string;
  endpoint: string;
  p256dh: string;
  auth_key: string;
  claim_token: string;
  notification_date: string;
}
export type PushResult = 'sent' | 'gone' | 'retry';

/** Send only to known Web Push services, never arbitrary URLs supplied by a browser. */
export function isPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    const host = url.hostname;
    return value.length <= 2048 && url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash && url.pathname !== '/' &&
      (host === 'fcm.googleapis.com' || /^(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com$/.test(host) ||
        /^(?:[a-z0-9-]+\.)*web\.push\.apple\.com$/.test(host) || /^(?:[a-z0-9-]+\.)+notify\.windows\.com$/.test(host));
  } catch { return false; }
}

export function dailyPushPayload(date: string) {
  return JSON.stringify({
    title: 'افتقاد اليوم 💙',
    body: 'دقائق من وقتك تفرق. افتح التطبيق للاطمئنان على مخدوميك وتسجيل متابعة اليوم.',
    tag: `daily-followup-${date}`,
    url: '/?tab=followup',
  });
}

export async function deliverPushBatch(
  rows: PushDelivery[],
  send: (row: PushDelivery, payload: string) => Promise<unknown>,
  finish: (row: PushDelivery, result: PushResult) => Promise<boolean>,
) {
  const stats = { claimed: rows.length, sent: 0, expired: 0, retry: 0, unconfirmed: 0 };
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(5, rows.length) }, async () => {
    while (cursor < rows.length) {
      const row = rows[cursor++];
      let result: PushResult = 'sent';
      if (!isPushEndpoint(row.endpoint) || !/^B[A-Za-z0-9_-]{86}$/.test(row.p256dh) || !/^[A-Za-z0-9_-]{22}$/.test(row.auth_key)) result = 'gone';
      else try { await send(row, dailyPushPayload(row.notification_date)); }
      catch (error) {
        const status = error && typeof error === 'object' && 'statusCode' in error ? error.statusCode : null;
        result = status === 404 || status === 410 ? 'gone' : 'retry';
      }
      try {
        if (await finish(row, result)) stats[result === 'gone' ? 'expired' : result]++;
        else stats.unconfirmed++;
      } catch { stats.unconfirmed++; }
    }
  }));
  return stats;
}
