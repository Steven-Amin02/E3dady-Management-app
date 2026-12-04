'use client';

import { useState, type FormEvent } from 'react';
import { useApp } from '@/context/AppContext';
import { uiError } from '@/lib/uiErrors';
import { CrossIcon } from '@/components/CrossIcon';

export function SignIn() {
  const { signIn, resetPassword, signOut, isSupabase, userId, syncError, retrySync } = useApp(s => ({
    signIn: s.signIn, resetPassword: s.resetPassword, signOut: s.signOut, isSupabase: s.isSupabase,
    userId: s.userId, syncError: s.syncError, retrySync: s.retrySync,
  }));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'signin' | 'recover'>('signin');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      if (mode === 'recover') {
        await resetPassword(email);
        setNotice('إذا كان البريد مسجلاً، ستصلك رسالة لاختيار كلمة مرور جديدة. تحقق من البريد غير المرغوب فيه أيضاً.');
      } else await signIn(email, password);
    } catch (error) { setError(uiError(error)); }
    finally { setBusy(false); }
  }
  function changeMode(next: 'signin' | 'recover') { setMode(next); setError(''); setNotice(''); }

  return <main className="min-h-dvh grid place-items-center p-5 bg-slate-50 dark:bg-slate-950" dir="rtl">
    <section className="w-full max-w-md space-y-5 rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900" aria-labelledby="signin-title">
      <CrossIcon className="h-9 w-9 text-sky-700 dark:text-sky-400" />
      <div><p className="mb-1 text-sm font-bold text-sky-800 dark:text-sky-300">خدمة إعدادي</p>
        <h1 id="signin-title" className="text-xl font-bold">{mode === 'recover' ? 'استعادة كلمة المرور' : userId ? 'إكمال الوصول إلى الخدمة' : 'أهلاً بك في الخدمة'}</h1>
      </div>
      {!isSupabase ? <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">اتصال الخدمة غير مُعدّ. تواصل مع مسؤول الخدمة لإكمال الإعداد.</p>
        : userId ? <div className="space-y-3">
          <p role="alert" className="text-sm text-amber-900 dark:text-amber-200">{syncError ? uiError(syncError) : 'تم الدخول، لكن تعذر تحميل ملف خدمتك. تحقق من الإنترنت، أو اطلب من مسؤول الخدمة ربط الحساب بملفك.'}</p>
          <button disabled={busy} className="btn-primary w-full" onClick={async () => { setBusy(true); try { await retrySync(); } finally { setBusy(false); } }}>{busy ? 'جارِ المحاولة…' : 'إعادة المحاولة'}</button>
          <button className="btn-secondary w-full" onClick={() => void signOut().catch(e => setError(uiError(e)))}>استخدام حساب آخر</button>
        </div> : <>
          <p className="text-sm text-slate-600 dark:text-slate-300">{mode === 'recover' ? 'أدخل بريد حسابك وسنرسل رابطاً آمناً لاختيار كلمة مرور جديدة.' : 'سجّل الدخول بحسابك للوصول إلى مخدوميك والحضور وجدول الخدمة.'}</p>
          <form onSubmit={submit} className="space-y-4">
            <div><label htmlFor="signin-email" className="mb-1 block text-sm font-bold">البريد الإلكتروني</label>
              <input id="signin-email" type="email" required autoComplete="username" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} dir="ltr" className="form-control" aria-describedby={error ? 'signin-error' : undefined} />
            </div>
            {mode === 'signin' && <div><label htmlFor="signin-password" className="mb-1 block text-sm font-bold">كلمة المرور</label>
              <div className="flex gap-2"><input id="signin-password" type={showPassword ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} dir="ltr" className="form-control min-w-0 flex-1" aria-describedby={error ? 'signin-error' : undefined} />
                <button type="button" className="btn-secondary shrink-0" aria-pressed={showPassword} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShowPassword(v => !v)}>{showPassword ? 'إخفاء' : 'إظهار'}</button>
              </div>
            </div>}
            {error && <p id="signin-error" role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
            <button disabled={busy} className="btn-primary w-full">{busy ? 'جارِ التنفيذ…' : mode === 'recover' ? 'إرسال رابط الاستعادة' : 'تسجيل الدخول'}</button>
          </form>
          <button disabled={busy} className="min-h-11 text-sm text-sky-800 underline dark:text-sky-300" onClick={() => changeMode(mode === 'signin' ? 'recover' : 'signin')}>{mode === 'signin' ? 'نسيت كلمة المرور؟' : 'العودة إلى تسجيل الدخول'}</button>
          <p className="border-t border-slate-200 pt-4 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">ليس لديك حساب؟ اطلب من مسؤول الخدمة إنشاء حساب دخول وربطه بملفك. وجود اسمك في دليل الخدام وحده لا يفعّل الدخول.</p>
        </>}
      {notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</p>}
      {error && userId && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    </section>
  </main>;
}
