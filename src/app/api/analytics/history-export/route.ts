import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';
import { fetchHistorySnapshot, HistoryExportError } from '@/lib/historyExport';
import { createHistoryWorkbook } from '@/lib/server/historyWorkbook';
import { serviceDate } from '@/lib/serviceDate';

export const runtime = 'nodejs';
export const maxDuration = 300;
const privateHeaders = { 'Cache-Control': 'private, no-store', Vary: 'Authorization' };

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || token.length > 16384) return Response.json({ error: 'سجّل الدخول لتنزيل سجل الخدمة.' }, { status: 401, headers: privateHeaders });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return Response.json({ error: 'اتصال الخدمة غير جاهز للتصدير.' }, { status: 503, headers: privateHeaders });
  try {
    // A user-scoped client preserves the same RLS permissions as the app. No admin key is used.
    const client = createClient<Database>(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data: identity, error: authError } = await client.auth.getUser(token);
    if (authError || !identity.user) return Response.json({ error: 'انتهت جلسة الدخول. سجّل الدخول مجدداً.' }, { status: 401, headers: privateHeaders });
    const { data: actor, error: actorError } = await client.from('servants').select('id').eq('auth_user_id', identity.user.id).abortSignal(request.signal).maybeSingle();
    if (actorError || !actor) return Response.json({ error: 'يلزم حساب خادم معتمد لتنزيل السجل.' }, { status: 403, headers: privateHeaders });
    const snapshot = await fetchHistorySnapshot(client, request.signal);
    const workbook = createHistoryWorkbook(snapshot, request.signal);
    const buffer = await workbook.xlsx.writeBuffer();
    request.signal.throwIfAborted();
    return new Response(new Uint8Array(buffer), { headers: {
      ...privateHeaders,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="service-history-${serviceDate(new Date(snapshot.exportedAt))}.xlsx"`,
      'X-Export-Attendance-Count': String(snapshot.attendance.length),
      'X-Export-Youth-Count': String(snapshot.youth.length),
    } });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499, headers: privateHeaders });
    if (error instanceof HistoryExportError) return Response.json({ error: error.message }, { status: 422, headers: privateHeaders });
    return Response.json({ error: 'تعذر تجهيز السجل الكامل. تحقق من الاتصال وحاول مجدداً؛ لم يُنزّل ملف ناقص.' }, { status: 503, headers: privateHeaders });
  }
}
