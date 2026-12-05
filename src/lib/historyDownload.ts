import { supabase } from '@/lib/supabase';

export const EXCEL_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Bind the entire download to the account that explicitly requested it. */
export async function prepareHistoryDownload(userId: string, signal: AbortSignal) {
  if (!supabase) throw new Error('اتصال الخدمة غير جاهز.');
  const sessionForOwner = async () => {
    signal.throwIfAborted();
    const { data, error } = await supabase!.auth.getSession();
    if (error || !data.session || data.session.user.id !== userId) throw new Error('تغير حساب الدخول. سجّل الدخول ثم جهّز الملف مجدداً.');
    return data.session;
  };
  const session = await sessionForOwner();
  const response = await fetch('/api/analytics/history-export', { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store', signal });
  if (!response.ok) {
    let message = 'تعذر تجهيز السجل الكامل. تحقق من الاتصال وحاول مجدداً.';
    try { const result = await response.json(); if (typeof result.error === 'string') message = result.error; } catch { /* Keep the readable fallback. */ }
    throw new Error(message);
  }
  if (!response.headers.get('Content-Type')?.includes(EXCEL_MIME)) throw new Error('لم يصل ملف Excel صالح. أعد تسجيل الدخول إلى النسخة المنشورة وحاول مجدداً.');
  const blob = await response.blob();
  await sessionForOwner();
  signal.throwIfAborted();
  if (!blob.size) throw new Error('وصل ملف فارغ. أعد المحاولة.');
  const supplied = response.headers.get('Content-Disposition')?.match(/filename="(service-history-\d{4}-\d{2}-\d{2}\.xlsx)"/)?.[1];
  const count = (header: string) => {
    const raw = response.headers.get(header);
    const value = raw === null ? NaN : Number(raw);
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  };
  return { blob, filename: supplied ?? 'service-history.xlsx', attendanceCount: count('X-Export-Attendance-Count'), youthCount: count('X-Export-Youth-Count') };
}
