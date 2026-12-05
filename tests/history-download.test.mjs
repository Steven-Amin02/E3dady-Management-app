import assert from 'node:assert/strict';
import { beforeEach, after, test } from 'node:test';
import { replaceSource, source } from './load-source.mjs';
let owner, reads, captured, response, afterFetch;
const originalFetch = globalThis.fetch;
replaceSource('src/lib/supabase.ts', { supabase: { auth: { getSession: async () => { reads++; return { data: { session: owner ? { user: { id: owner }, access_token: 'synthetic-session-token' } : null }, error: null }; } } } });
const { prepareHistoryDownload, EXCEL_MIME } = source('src/lib/historyDownload.ts');
beforeEach(() => {
  owner = 'user-a'; reads = 0; captured = null; afterFetch = () => {};
  response = new Response('PK-synthetic-test-bytes', { headers: { 'Content-Type': EXCEL_MIME, 'Content-Disposition': 'attachment; filename="service-history-2026-12-05.xlsx"', 'X-Export-Attendance-Count': '5001', 'X-Export-Youth-Count': '100' } });
  globalThis.fetch = async (url, options) => { captured = { url, options }; afterFetch(); return response; };
});
after(() => { globalThis.fetch = originalFetch; });

test('the full download uses the current user token and is independent of dashboard filters', async () => {
  const file = await prepareHistoryDownload('user-a', new AbortController().signal);
  assert.equal(captured.url, '/api/analytics/history-export');
  assert.equal(captured.options.method, 'POST');
  assert.equal(captured.options.cache, 'no-store');
  assert.equal(captured.options.headers.Authorization, 'Bearer synthetic-session-token');
  assert.equal(captured.options.body, undefined);
  assert.equal(file.filename, 'service-history-2026-12-05.xlsx');
  assert.equal(file.attendanceCount, 5001); assert.equal(file.youthCount, 100);
  assert.equal(reads, 2);
});

test('an account change before or during download prevents publishing its file', async () => {
  owner = 'other';
  await assert.rejects(prepareHistoryDownload('user-a', new AbortController().signal), /تغير حساب/);
  assert.equal(captured, null);
  owner = 'user-a'; afterFetch = () => { owner = 'other'; };
  await assert.rejects(prepareHistoryDownload('user-a', new AbortController().signal), /تغير حساب/);
});

test('server failures and HTML login pages cannot become corrupted Excel downloads', async () => {
  response = Response.json({ error: 'سجّل الدخول مجدداً.' }, { status: 401 });
  await assert.rejects(prepareHistoryDownload('user-a', new AbortController().signal), /سجّل الدخول/);
  response = new Response('<html>Sign in</html>', { headers: { 'Content-Type': 'text/html' } });
  await assert.rejects(prepareHistoryDownload('user-a', new AbortController().signal), /ملف Excel صالح/);
});

test('canceling and empty responses never expose a ready-to-save file', async () => {
  const controller = new AbortController(); afterFetch = () => controller.abort();
  await assert.rejects(prepareHistoryDownload('user-a', controller.signal), error => error.name === 'AbortError');
  afterFetch = () => {}; response = new Response('', { headers: { 'Content-Type': EXCEL_MIME } });
  await assert.rejects(prepareHistoryDownload('user-a', new AbortController().signal), /ملف فارغ/);
});
