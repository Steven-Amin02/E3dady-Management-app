'use client';

import { useState, type FormEvent } from 'react';
import { useApp } from '@/context/AppContext';
import { passwordValidation } from '@/lib/authRecovery';
import { uiError } from '@/lib/uiErrors';
import { CheckCircle2, KeyRound } from 'lucide-react';

export function ResetPassword() {
  const { userId, recoveryUserId, recoveryError, updatePassword, finishPasswordRecovery, resetPassword } = useApp(s => ({
    userId: s.userId, recoveryUserId: s.recoveryUserId, recoveryError: s.recoveryError, updatePassword: s.updatePassword,
    finishPasswordRecovery: s.finishPasswordRecovery, resetPassword: s.resetPassword,
  }));
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [email, setEmail] = useState('');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [complete, setComplete] = useState(false);
  const ready = !!userId && userId === recoveryUserId && !recoveryError;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const invalid = passwordValidation(password, confirmation);
    if (invalid) { setError(invalid); return; }
    setBusy(true); setError('');
    try { await updatePassword(password, confirmation); setPassword(''); setConfirmation(''); setComplete(true); }
    catch (error) { setError(uiError(error)); }
    finally { setBusy(false); }
  }
  async function resend(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { await resetPassword(email); setNotice('إذا كان البريد مسجلاً، ستصلك رسالة برابط جديد. افتح أحدث رسالة فقط.'); }
    catch (error) { setError(uiError(error)); }
    finally { setBusy(false); }
  }

  return <main className="min-h-dvh grid place-items-center p-5 bg-slate-50 dark:bg-slate-950" dir="rtl">
    <section className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900 space-y-5" aria-labelledby="password-reset-title">
      {complete ? <>
        <CheckCircle2 className="h-10 w-10 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
        <h1 id="password-reset-title" className="text-xl font-bold">تم تغيير كلمة المرور</h1>
        <p role="status" className="text-sm text-slate-600 dark:text-slate-300">استخدم كلمة المرور الجديدة عند تسجيل الدخول في المرة القادمة.</p>
        <button className="btn-primary w-full" onClick={finishPasswordRecovery}>متابعة إلى الخدمة</button>
      </> : <>
        <KeyRound className="h-9 w-9 text-sky-700 dark:text-sky-400" aria-hidden="true" />
        <h1 id="password-reset-title" className="text-xl font-bold">اختر كلمة مرور جديدة</h1>
        {recoveryError ? <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950/30 dark:text-amber-200">{recoveryError}</p>
          : !ready ? <p role="status" className="text-sm text-slate-600 dark:text-slate-300">جارِ التحقق من رابط الاستعادة…</p> : <p className="text-sm text-slate-600 dark:text-slate-300">سيبقى حسابك وملف خدمتك وسجلك كما هم.</p>}
        {ready && <form onSubmit={submit} className="space-y-4">
          <div><label htmlFor="new-password" className="mb-1 block text-sm font-bold">كلمة المرور الجديدة</label>
            <input id="new-password" type={visible ? 'text' : 'password'} value={password} onChange={e => { setPassword(e.target.value); setError(''); }} autoComplete="new-password" minLength={8} required dir="ltr" className="form-control" aria-describedby="new-password-help reset-form-error" />
            <p id="new-password-help" className="mt-1 text-sm text-slate-600 dark:text-slate-300">٨ أحرف على الأقل. اختر كلمة طويلة يصعب تخمينها.</p>
          </div>
          <div><label htmlFor="confirm-password" className="mb-1 block text-sm font-bold">تأكيد كلمة المرور</label>
            <input id="confirm-password" type={visible ? 'text' : 'password'} value={confirmation} onChange={e => { setConfirmation(e.target.value); setError(''); }} autoComplete="new-password" minLength={8} required dir="ltr" className="form-control" aria-describedby="reset-form-error" aria-invalid={!!confirmation && password !== confirmation} />
          </div>
          <button type="button" className="min-h-11 text-sm text-sky-800 underline dark:text-sky-300" aria-pressed={visible} onClick={() => setVisible(v => !v)}>{visible ? 'إخفاء كلمات المرور' : 'إظهار كلمات المرور'}</button>
          {error && <p id="reset-form-error" role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
          <button disabled={busy} className="btn-primary w-full">{busy ? 'جارِ تغيير كلمة المرور…' : 'حفظ كلمة المرور الجديدة'}</button>
        </form>}
        {!ready && <form onSubmit={resend} className="space-y-3">
          <label htmlFor="reset-email" className="block text-sm font-bold">البريد الإلكتروني للحساب</label>
          <input id="reset-email" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" dir="ltr" className="form-control" />
          <button disabled={busy} className="btn-primary w-full">{busy ? 'جارِ الإرسال…' : 'طلب رابط استعادة جديد'}</button>
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        </form>}
        {notice && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300">{notice}</p>}
        <button disabled={busy} className="btn-secondary w-full" onClick={finishPasswordRecovery}>{userId ? 'متابعة إلى الخدمة' : 'العودة إلى تسجيل الدخول'}</button>
      </>}
    </section>
  </main>;
}

