import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { beforeEach, after, test } from 'node:test';
import ExcelJS from 'exceljs';
import { replaceSource, source } from './load-source.mjs';
const require = createRequire(import.meta.url);
replaceSource('node_modules/server-only/index.js', {});
let captured, authorized, linked, fetched, fail;
replaceSource(path.relative(process.cwd(), require.resolve('@supabase/supabase-js')), { createClient(url, key, options) {
  captured = { url, key, options };
  return { auth: { getUser: async () => ({ data: { user: authorized ? { id: 'synthetic-user' } : null }, error: authorized ? null : new Error('invalid') }) }, from: () => {
    const query = { select: () => query, eq: () => query, abortSignal: () => query, maybeSingle: async () => ({ data: linked ? { id: 'synthetic-servant' } : null, error: null }) };
    return query;
  } };
} });
const { HistoryExportError } = source('src/lib/historyExport.ts');
replaceSource('src/lib/historyExport.ts', { HistoryExportError, fetchHistorySnapshot: async (_client, signal) => {
  fetched++;
  signal.throwIfAborted();
  if (fail) throw new Error('PRIVATE_DATABASE_DETAIL');
  return { youth: [], servants: [], attendance: [], followUps: [], schedules: [], schoolYears: [], tasks: [], startedAt: '2026-12-05T10:00:00Z', exportedAt: '2026-12-05T10:01:00Z' };
} });
const { POST } = source('src/app/api/analytics/history-export/route.ts');
const oldUrl = process.env.NEXT_PUBLIC_SUPABASE_URL, oldKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
beforeEach(() => { captured = null; authorized = true; linked = true; fetched = 0; fail = false; process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://synthetic.invalid'; process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-test-key'; });
after(() => {
  if (oldUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = oldUrl;
  if (oldKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY; else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = oldKey;
});
const request = (token = 'synthetic-user-token', signal) => new Request('https://app.invalid/api/analytics/history-export', { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, signal });

test('anonymous, expired and unlinked accounts cannot export any history', async () => {
  assert.equal((await POST(request(''))).status, 401); assert.equal(captured, null);
  authorized = false; assert.equal((await POST(request())).status, 401);
  authorized = true; linked = false; assert.equal((await POST(request())).status, 403);
  assert.equal(fetched, 0);
});

test('the export authenticates with the caller token and public key, never an administrator client', async () => {
  const response = await POST(request());
  assert.equal(response.status, 200);
  assert.equal(captured.key, 'public-test-key');
  assert.equal(captured.options.global.headers.Authorization, 'Bearer synthetic-user-token');
  assert.ok(response.headers.get('Cache-Control').includes('no-store'));
  assert.equal(response.headers.get('Vary'), 'Authorization');
  assert.ok(response.headers.get('Content-Disposition').includes('service-history-2026-12-05.xlsx'));
  const reopened = new ExcelJS.Workbook(); await reopened.xlsx.load(Buffer.from(await response.arrayBuffer()));
  assert.equal(reopened.worksheets.length, 10);
  assert.equal(fetched, 1);
});

test('a failed or aborted export returns no partial workbook or private server details', async () => {
  fail = true;
  const failure = await POST(request()); assert.equal(failure.status, 503);
  assert.ok(!(await failure.text()).includes('PRIVATE_DATABASE_DETAIL'));
  fail = false; const controller = new AbortController(); controller.abort();
  const canceled = await POST(request('synthetic-user-token', controller.signal));
  assert.equal(canceled.status, 499);
});
