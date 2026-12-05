'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, FileSpreadsheet, LoaderCircle, Share2, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { EXCEL_MIME, prepareHistoryDownload } from '@/lib/historyDownload';

interface ReadyFile { ownerId: string; url: string; filename: string; file: File | null; canShare: boolean; attendanceCount: number | null; youthCount: number | null }
const n = (value: number) => new Intl.NumberFormat('ar-EG').format(value);

export function HistoryExportPanel() {
  const { userId, status, pending, drafts } = useApp(s => ({ userId: s.userId, status: s.status, pending: s.pendingOperations.length, drafts: Object.values(s.attendanceDrafts).some(draft => Object.keys(draft).length > 0) }));
  const [busyOwner, setBusyOwner] = useState<string | null>(null);
  const busy = busyOwner !== null && busyOwner === userId;
  const [prepared, setReady] = useState<ReadyFile | null>(null);
  const ready = prepared?.ownerId === userId ? prepared : null;
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const work = useRef<{ active: boolean; controller: AbortController | null; url: string | null }>({ active: true, controller: null, url: null });
  useEffect(() => {
    const state = work.current;
    state.active = true;
    return () => { state.active = false; state.controller?.abort(); if (state.url) URL.revokeObjectURL(state.url); };
  }, [userId]);

  async function prepare() {
    if (!userId || busy) return;
    const state = work.current;
    const controller = new AbortController();
    state.controller?.abort(); state.controller = controller;
    if (state.url) URL.revokeObjectURL(state.url);
    state.url = null;
    setReady(null); setBusyOwner(userId); setError(''); setMessage('');
    try {
      const result = await prepareHistoryDownload(userId, controller.signal);
      if (!state.active || state.controller !== controller || controller.signal.aborted) return;
      const url = URL.createObjectURL(result.blob);
      state.url = url;
      const file = typeof File === 'function' ? new File([result.blob], result.filename, { type: EXCEL_MIME }) : null;
      let canShare = false;
      try { canShare = !!file && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] }); } catch { /* Download remains available. */ }
      setReady({ ownerId: userId, url, filename: result.filename, file, canShare, attendanceCount: result.attendanceCount, youthCount: result.youthCount });
    } catch (error) {
      if (state.active && state.controller === controller && !controller.signal.aborted) setError(error instanceof Error ? error.message : 'تعذر تجهيز ملف Excel. حاول مجدداً.');
    } finally {
      if (state.active && state.controller === controller) { state.controller = null; setBusyOwner(null); }
    }
  }
  function cancel() {
    work.current.controller?.abort(); work.current.controller = null;
    setBusyOwner(null); setMessage('أُلغي تجهيز الملف. يمكنك المحاولة لاحقاً.');
  }
  async function share() {
    if (!ready?.file) return;
    try { await navigator.share({ files: [ready.file], title: 'سجل الخدمة الكامل' }); }
    catch (error) { if (!(error instanceof Error && error.name === 'AbortError')) setError('تعذرت مشاركة الملف. استخدم زر حفظ ملف Excel بدلاً من ذلك.'); }
  }

  return <section id="analytics-history-export" aria-labelledby="history-export-title" aria-busy={busy} className="scroll-mt-24 rounded-2xl border border-sky-200 bg-white p-4 dark:border-sky-800 dark:bg-slate-900 sm:p-5">
    <div className="flex items-start gap-3"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"><FileSpreadsheet className="h-5 w-5" aria-hidden="true" /></span><div className="min-w-0"><h3 id="history-export-title" className="text-base font-bold">السجل الكامل · Excel</h3><p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">جميع السنوات والمخدومين، بما فيها الملفات المؤرشفة. مرشحات اللوحة لا تحدّ هذا التصدير.</p></div></div>
    <details className="mt-2 text-sm text-slate-600 dark:text-slate-300"><summary className="min-h-11 cursor-pointer py-2 font-bold">ماذا يتضمن الملف؟</summary><p className="pb-3 leading-7">ملفات المخدومين، كل سجلات الحضور، ملخصات المخدومين والجلسات، الافتقاد والتكليفات اليومية، ترتيبات الخدمة، السجل الدراسي، والخدام، وفق صلاحيات حسابك.</p></details>
    {(pending > 0 || drafts) && <p className="mb-3 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">لديك تغييرات لم تتأكد مزامنتها. الملف يشمل السجلات المحفوظة على الخادم فقط؛ احفظ التغييرات وأكمل المزامنة لتضمينها.</p>}
    {status === 'offline' && <p className="mb-3 text-sm leading-6 text-slate-600 dark:text-slate-300">اتصل بالإنترنت لتجهيز جميع السنوات من الخدمة.</p>}
    <div className="flex flex-col gap-2 sm:flex-row">
      <button type="button" className="btn-secondary w-full sm:w-auto" disabled={busy || !userId || status === 'offline'} onClick={() => void prepare()}>{busy ? <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" /> : <FileSpreadsheet aria-hidden="true" className="h-4 w-4" />}{busy ? 'جارِ تجهيز جميع السنوات…' : ready ? 'تجهيز نسخة أحدث' : 'تجهيز السجل الكامل بصيغة Excel'}</button>
      {busy && <button type="button" className="btn-secondary" onClick={cancel}><X aria-hidden="true" className="h-4 w-4" />إلغاء التجهيز</button>}
    </div>
    {busy && <p role="status" className="mt-3 text-sm leading-6 text-slate-600 dark:text-slate-300">قد يستغرق السجل الكبير بعض الوقت. يمكنك إلغاء التجهيز؛ لن ينزل ملف ناقص.</p>}
    {ready && <div className="mt-3 space-y-3 rounded-xl bg-emerald-50 p-3 dark:bg-emerald-950/40"><p role="status" className="text-sm font-bold leading-6 text-emerald-950 dark:text-emerald-100">الملف جاهز للحفظ{ready.youthCount !== null && ready.attendanceCount !== null ? ` · ${n(ready.youthCount)} مخدوماً و${n(ready.attendanceCount)} سجل حضور` : ''}.</p><div className="grid gap-2 sm:flex"><a className="btn-primary" href={ready.url} download={ready.filename}><Download aria-hidden="true" className="h-4 w-4" />حفظ ملف Excel</a>{ready.canShare && <button type="button" className="btn-secondary" onClick={() => void share()}><Share2 aria-hidden="true" className="h-4 w-4" />مشاركة الملف</button>}</div><p className="text-xs leading-6 text-slate-600 dark:text-slate-300">على الهاتف، اختر حفظ في «الملفات» أو افتحه باستخدام Excel. يحتوي الملف على السجل الكامل، دون مرشحات الفترة أو البحث.</p></div>}
    {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm leading-6 text-rose-900 dark:bg-rose-950/40 dark:text-rose-100">{error}</p>}
    {message && <p role="status" className="mt-3 text-sm text-slate-600 dark:text-slate-300">{message}</p>}
  </section>;
}
