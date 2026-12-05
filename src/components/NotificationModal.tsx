'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, BellOff, Check, Send, X } from 'lucide-react';
import { Portal } from '@/components/Portal';
import { disableDailyPush, enableDailyPush, getDailyPushSettings, getDevicePushSubscription, pushCapabilities, testDeviceNotification, type DailyPushSettings } from '@/lib/pushNotifications';

interface NotificationModalProps { isOpen: boolean; onClose: () => void }
const hourLabel = (hour: number) => `${new Intl.NumberFormat('ar-EG').format(hour % 12 || 12)} ${hour < 12 ? 'صباحاً' : 'مساءً'}`;

export function NotificationModal({ isOpen, onClose }: NotificationModalProps) {
  const [settings, setSettings] = useState<DailyPushSettings | null>(null);
  const [localSubscription, setLocalSubscription] = useState(false);
  const [capabilities, setCapabilities] = useState({ supported: false, needsInstall: false });
  const [permission, setPermission] = useState<NotificationPermission>('default');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const reads = useRef({ sequence: 0, active: true });

  const readSettings = useCallback(() => {
    const state = reads.current;
    const sequence = ++state.sequence;
    return Promise.allSettled([getDevicePushSubscription(), getDailyPushSettings()]).then(([device, settings]) => {
      if (!state.active || sequence !== state.sequence) return;
      setLocalSubscription(device.status === 'fulfilled' && Boolean(device.value));
      setCapabilities(pushCapabilities());
      setPermission(typeof Notification === 'undefined' ? 'default' : Notification.permission);
      if (settings.status === 'fulfilled') setSettings(settings.value);
      else setError(settings.reason instanceof Error ? settings.reason.message : 'تعذر تحميل إعدادات التذكيرات. حاول مجدداً.');
      setLoading(false);
    });
  }, []);
  useEffect(() => {
    if (!isOpen) return;
    const state = reads.current;
    state.active = true;
    void readSettings();
    const focus = () => { void readSettings(); };
    window.addEventListener('focus', focus);
    return () => { state.active = false; state.sequence++; window.removeEventListener('focus', focus); };
  }, [isOpen, readSettings]);

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(success); }
    catch (error) { setError(error instanceof Error ? error.message : 'تعذر تحديث الإشعارات. حاول مجدداً.'); }
    finally { await readSettings(); setBusy(false); }
  }

  if (!isOpen) return null;
  const enabled = settings?.subscribed === true;
  const canEnable = !loading && !busy && settings?.available && capabilities.supported && !capabilities.needsInstall && permission !== 'denied';

  return <Portal onClose={onClose}>
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 backdrop-blur-sm sm:p-4">
      <div className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-700">
          <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200"><Bell aria-hidden="true" className="h-5 w-5" /></span><h2 className="text-base font-bold">التذكيرات اليومية</h2></div>
          <button type="button" data-dialog-close aria-label="إغلاق إعدادات التذكيرات" onClick={onClose} className="grid min-h-11 min-w-11 place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-4 overflow-y-auto p-5">
          <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900 dark:bg-sky-950/30">
            <p className="font-bold text-sky-950 dark:text-sky-100">دقائق من وقتك تفرق 💙</p>
            <p className="mt-2 text-sm leading-7 text-slate-700 dark:text-slate-200">تذكير كل يوم{settings ? ` الساعة ${hourLabel(settings.hour)} بتوقيت القاهرة` : ''} لفتح التطبيق وافتقاد مخدوميك، حتى والتطبيق مغلق.</p>
            <p className="mt-2 text-xs leading-6 text-slate-600 dark:text-slate-300">الإعداد يخص هذا الجهاز وحسابك الحالي. توقيت الوصول يعتمد أيضاً على اتصال الجهاز وإعدادات نظامه.</p>
          </div>

          {loading ? <p role="status" className="text-sm">جارِ تحميل إعدادات هذا الجهاز…</p> : <div className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-bold">التذكير اليومي على هذا الجهاز</span><span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold ${enabled && settings?.available ? 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'}`}>{enabled && settings?.available ? <><Check aria-hidden="true" className="h-3 w-3" />مفعّل</> : enabled ? 'الخدمة متوقفة مؤقتاً' : 'غير مفعّل'}</span></div>
            {capabilities.needsInstall && <p className="rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">على iPhone وiPad: اضغط مشاركة، ثم «إضافة إلى الشاشة الرئيسية»، وافتح التطبيق من الأيقونة لتفعيل الإشعارات.</p>}
            {!capabilities.supported && !capabilities.needsInstall && <p className="text-sm leading-6 text-slate-600 dark:text-slate-300">هذا المتصفح لا يدعم إشعارات الجهاز هنا. استخدم متصفحاً حديثاً وافتح رابط التطبيق الآمن.</p>}
            {permission === 'denied' && <p className="text-sm leading-6 text-rose-800 dark:text-rose-200">إشعارات الموقع محظورة. اسمح بها من إعدادات الموقع في المتصفح، ثم عُد لهذه الشاشة.</p>}
            {settings && !settings.available && <p className="text-sm leading-6 text-amber-950 dark:text-amber-100">التذكيرات اليومية غير جاهزة للإرسال بعد. تواصل مع مسؤول الخدمة لتفعيلها.</p>}
            {enabled ? <button type="button" disabled={busy} className="btn-secondary w-full" onClick={() => void run(disableDailyPush, 'أُوقف التذكير اليومي على هذا الجهاز.')}><BellOff aria-hidden="true" className="h-4 w-4" />{busy ? 'جارِ التحديث…' : 'إيقاف التذكير اليومي'}</button> : <button type="button" disabled={!canEnable} className="btn-primary w-full" onClick={() => void run(enableDailyPush, 'تم تفعيل التذكير اليومي لهذا الجهاز.')}><Bell aria-hidden="true" className="h-4 w-4" />{busy ? 'جارِ التفعيل…' : 'تفعيل التذكير اليومي'}</button>}
            {!enabled && localSubscription && <button type="button" disabled={busy} className="btn-secondary w-full" onClick={() => void run(disableDailyPush, 'أُوقفت إشعارات هذا الجهاز.')}><BellOff aria-hidden="true" className="h-4 w-4" />إيقاف إشعارات هذا الجهاز</button>}
          </div>}

          <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-700"><button type="button" className="btn-secondary w-full" disabled={busy || permission !== 'granted' || !capabilities.supported} onClick={() => void run(testDeviceNotification, 'أُرسل اختبار الجهاز. إذا لم يظهر، راجع إعدادات الإشعارات ووضع عدم الإزعاج.')}><Send aria-hidden="true" className="h-4 w-4" />اختبار إشعار الجهاز الآن</button><p className="text-xs leading-6 text-slate-600 dark:text-slate-300">الاختبار يفحص عرض الإشعار على الجهاز. التذكير اليومي يحتاج إلى تفعيله من الزر أعلاه.</p></div>
          {error && <div role="alert" className="rounded-xl bg-rose-50 p-3 text-sm leading-6 text-rose-900 dark:bg-rose-950/40 dark:text-rose-100"><p>{error}</p><button type="button" disabled={busy} onClick={() => { setError(''); void readSettings(); }} className="mt-1 min-h-11 font-bold underline">تحديث الحالة</button></div>}
          {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm leading-6 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-100">{message}</p>}
          <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">التذكير عام، ويُفتح منه افتقاد اليوم. لا نعرض أسماء المخدومين أو أرقامهم على شاشة القفل. يمكنك إيقافه من هذه الشاشة في أي وقت.</p>
        </div>
      </div>
    </div>
  </Portal>;
}
