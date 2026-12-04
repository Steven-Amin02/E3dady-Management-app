'use client';
import { useState } from 'react';
import { useApp } from '@/context/AppContext';
import { formatDateArabic } from '@/lib/utils';
import { uiError } from '@/lib/uiErrors';

export function SyncStatus({ onReviewAttendance }: { onReviewAttendance?: (date: string) => void }) {
  const { status, pendingOperations, syncError, error, dismissError, retrySync, discardOperation, reviewAttendanceOperation, youth, isAdmin, hasLegacyBackup, downloadLegacyBackup } = useApp(s => ({
    status: s.status, pendingOperations: s.pendingOperations, syncError: s.syncError, error: s.error,
    dismissError: s.dismissError, retrySync: s.retrySync, discardOperation: s.discardOperation,
    reviewAttendanceOperation: s.reviewAttendanceOperation, youth: s.youth,
    isAdmin: s.isAdmin, hasLegacyBackup: s.hasLegacyBackup, downloadLegacyBackup: s.downloadLegacyBackup,
  }));
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  if (status === 'online' && !pendingOperations.length && !syncError && !error && !actionError && !(isAdmin && hasLegacyBackup)) return null;
  async function run(action: () => Promise<unknown>) {
    setBusy(true); setActionError('');
    try { await action(); } catch (error) { setActionError(uiError(error)); } finally { setBusy(false); }
  }
  return <aside id="sync-status" className="scroll-mt-24 my-3 space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-slate-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-slate-100" aria-label="حالة حفظ العمل" aria-live="polite">
    <p className="font-bold">{status === 'offline' ? 'بدون إنترنت — عملك محفوظ على هذا الجهاز' : pendingOperations.some(op => op.blocked) ? 'تعديلات تحتاج إلى مراجعتك' : 'متابعة حفظ العمل'}</p>
    {pendingOperations.length > 0 && <p>{pendingOperations.length} عملية محفوظة على الجهاز؛ لم تؤكد الخدمة حفظها بعد.</p>}
    {syncError && !pendingOperations.some(op => op.error === syncError) && <p role="alert">{uiError(syncError)}</p>}
    {error && <div role="alert"><p>{uiError(error)}</p><button className="min-h-11 underline" onClick={dismissError}>إغلاق الرسالة</button></div>}
    {actionError && <p role="alert">{actionError}</p>}
    {pendingOperations.map(op => <div key={op.id} className="border-t border-amber-300 pt-3 dark:border-amber-800 space-y-2">
      <p className="font-bold">{op.kind === 'contact' ? 'افتقاد: ' + (youth.find(y => y.id === op.youthId)?.name ?? 'أحد المخدومين') : 'حضور: ' + [...new Set(op.changes.map(c => formatDateArabic(c.session_date)))].join('، ') + ' · ' + op.changes.length + ' تعديل'}</p>
      <p>{op.blocked ? 'تحتاج مراجعة قبل إعادة الحفظ' : 'بانتظار الإرسال تلقائياً عند توفر الاتصال'}</p>
      {op.error && <p className="text-red-800 dark:text-red-300">{uiError(op.error)}</p>}
      {op.kind === 'attendance' && <button disabled={busy} className="min-h-11 underline" onClick={() => void run(async () => {
        const date = op.blocked ? await reviewAttendanceOperation(op.id) : op.changes[0]?.session_date;
        if (date) onReviewAttendance?.(date);
      })}>{op.blocked ? 'مراجعة التعديلات مع الاحتفاظ بها' : 'فتح جلسة الحضور'}</button>}
      {op.blocked && <button disabled={busy} className="block min-h-11 text-red-800 underline dark:text-red-300" onClick={() => {
        if (window.confirm('إلغاء هذه التعديلات غير المرسلة؟ سيبقى سجل الخدمة كما هو، ولن يمكن استرجاع هذه المحاولة.')) void run(() => discardOperation(op.id));
      }}>إلغاء هذه العملية فقط</button>}
    </div>)}
    <button disabled={busy} className="btn-primary" onClick={() => void run(retrySync)}>{busy ? 'جارِ التنفيذ…' : 'إعادة محاولة الاتصال والحفظ'}</button>
    {isAdmin && hasLegacyBackup && <details><summary className="min-h-11 cursor-pointer py-3 font-bold">نسخة محلية قديمة للمراجعة</summary><p>احتُفظ بها ولم تُرفع تلقائياً للخدمة.</p><button disabled={busy} className="min-h-11 underline" onClick={() => void run(downloadLegacyBackup)}>تنزيل النسخة القديمة</button></details>}
  </aside>;
}
