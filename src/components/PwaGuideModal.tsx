'use client';

import { useSyncExternalStore } from 'react';
import { Smartphone } from 'lucide-react';
import { Portal } from '@/components/Portal';

function subscribe(listener: () => void) {
  const query = window.matchMedia('(display-mode: standalone)');
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}
function deviceSnapshot() {
  if (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone) return 'installed';
  if (/iPhone|iPad|iPod/i.test(navigator.userAgent)) return 'ios';
  if (/Android/i.test(navigator.userAgent)) return 'android';
  return 'desktop';
}
export function PwaGuideModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const device = useSyncExternalStore(subscribe, deviceSnapshot, () => 'desktop');
  if (!isOpen) return null;
  return <Portal onClose={onClose}><div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
    <section className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white p-5 dark:bg-slate-900 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Smartphone className="h-6 w-6 text-sky-700 dark:text-sky-400" />إضافة للشاشة الرئيسية</h2>
        <button data-dialog-close aria-label="إغلاق إرشادات التثبيت" className="btn-secondary min-w-11 px-2" onClick={onClose}>إغلاق</button>
      </div>
      {device === 'installed' ? <p role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200">التطبيق مفتوح بالفعل من الشاشة الرئيسية. كل شيء جاهز.</p> : <>
        <p className="text-sm text-slate-700 dark:text-slate-300">افتح الخدمة بضغطة واحدة من شاشة جهازك، واحتفظ بعملك عند انقطاع الإنترنت.</p>
        <ol className="list-decimal pr-5 space-y-3 text-sm leading-relaxed">
          {device === 'ios' ? <>
            <li>افتح رابط الخدمة في Safari.</li><li>افتح قائمة المشاركة، ثم اختر «إضافة إلى الشاشة الرئيسية».</li><li>اضغط «إضافة»، ثم افتح أيقونة الخدمة.</li>
          </> : device === 'android' ? <>
            <li>افتح رابط الخدمة في Chrome.</li><li>افتح قائمة المتصفح واختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت التطبيق».</li><li>افتح أيقونة الخدمة من الشاشة الرئيسية.</li>
          </> : <>
            <li>افتح قائمة المتصفح أو أيقونة التثبيت بجوار شريط العنوان.</li><li>اختر «تثبيت التطبيق» إن كان الخيار متاحاً.</li><li>على هاتفك، افتح هذا الرابط واتبع خطوات الإضافة للشاشة الرئيسية.</li>
          </>}
        </ol>
        <p className="rounded-xl bg-slate-100 p-3 text-sm text-slate-700 dark:bg-slate-800 dark:text-slate-300">سجّل الدخول مع توفر الإنترنت أولاً لتحميل بياناتك. العمل دون إنترنت يحتاج إلى تحميل سابق على هذا الجهاز؛ المزامنة تتم عند عودة الاتصال.</p>
      </>}
      <button className="btn-primary w-full" onClick={onClose}>تم</button>
    </section>
  </div></Portal>;
}
