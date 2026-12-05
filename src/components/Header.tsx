'use client';

import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { CrossIcon } from '@/components/CrossIcon';
import type { TabType } from '@/components/BottomNav';
import { Bell, LogOut, Smartphone, MoreHorizontal, ShieldCheck, ChevronRight, BarChart3 } from 'lucide-react';
import { uiError } from '@/lib/uiErrors';

interface HeaderProps {
  onOpenNotifications: () => void;
  onOpenPwaGuide: () => void;
  onNavigate: (tab: TabType) => void;
  activeTab: TabType;
  onReviewPending: () => void;
}
const titles: Record<TabType, string> = { followup: 'الافتقاد', attendance: 'الحضور', youth: 'المخدومون', schedule: 'ترتيبات الخدمة', birthdays: 'أعياد الميلاد', analytics: 'لوحة التحليلات', servants: 'إدارة الخدام' };

export function Header({ onOpenNotifications, onOpenPwaGuide, onNavigate, activeTab, onReviewPending }: HeaderProps) {
  const { currentServant, status, isAdmin, signOut, pendingOperations } = useApp(s => ({
    currentServant: s.currentServant, status: s.status, isAdmin: s.isAdmin, signOut: s.signOut, pendingOperations: s.pendingOperations,
  }));
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const secondary = activeTab === 'servants' || activeTab === 'analytics';
  useEffect(() => {
    if (!menuOpen) return;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !menu.current?.contains(event.target)) setMenuOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [menuOpen]);
  async function exit() {
    setBusy(true); setError('');
    try { await signOut(); }
    catch (error) { setError(uiError(error)); setMenuOpen(false); }
    finally { setBusy(false); }
  }
  const connection = status === 'offline' ? 'بدون إنترنت' : status === 'error' ? 'تحتاج المزامنة للمراجعة' : pendingOperations.length ? 'تغييرات تنتظر الإرسال' : status === 'online' ? 'متصل' : 'جارِ الاتصال';
  return <header className="sticky top-0 z-40 border-b border-slate-200 bg-white dark:bg-slate-900 dark:border-slate-700">
    <div className="max-w-6xl mx-auto px-4 min-h-16 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {secondary ? <button className="min-h-11 min-w-11 rounded-xl border border-slate-200 dark:border-slate-700 grid place-items-center" aria-label="العودة إلى الافتقاد" onClick={() => onNavigate('followup')}><ChevronRight className="h-5 w-5" /></button> : <CrossIcon className="w-7 h-7 shrink-0 text-sky-700 dark:text-sky-400" />}
        <div className="min-w-0"><h1 className="text-base font-bold">{secondary || activeTab === 'schedule' || activeTab === 'birthdays' ? titles[activeTab] : 'خدمة إعدادي'}</h1><p className="text-sm text-slate-600 dark:text-slate-300"><span>{currentServant?.name}</span><span className="mx-1" aria-hidden="true">·</span><span>{connection}</span></p></div>
      </div>
      <div ref={menu} className="relative shrink-0">
        <button ref={menuButton} className="min-h-11 min-w-11 grid place-items-center rounded-xl border border-slate-200 dark:border-slate-700" aria-label="المزيد" aria-controls="account-actions" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><MoreHorizontal className="w-5 h-5" /></button>
        {menuOpen && <div id="account-actions" className="absolute left-0 top-14 z-50 w-64 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-slate-900" aria-label="إجراءات الحساب والخدمة">
          <button className="menu-action" aria-current={activeTab === 'analytics' ? 'page' : undefined} onClick={() => { setMenuOpen(false); onNavigate('analytics'); }}><BarChart3 className="w-5 h-5" />لوحة التحليلات</button>
          {isAdmin && <button className="menu-action" onClick={() => { setMenuOpen(false); onNavigate('servants'); }}><ShieldCheck className="w-5 h-5" />الخدام وحسابات الدخول</button>}
          <button className="menu-action" onClick={() => { setMenuOpen(false); onOpenNotifications(); }}><Bell className="w-5 h-5" />اختبار إشعار الجهاز</button>
          <button className="menu-action" onClick={() => { setMenuOpen(false); onOpenPwaGuide(); }}><Smartphone className="w-5 h-5" />إضافة للشاشة الرئيسية</button>
          <button disabled={busy} className="menu-action mt-1 border-t border-slate-200 text-red-700 dark:border-slate-700 dark:text-red-300" onClick={() => void exit()}><LogOut className="w-5 h-5" />{busy ? 'جارِ الخروج…' : 'تسجيل الخروج'}</button>
        </div>}
      </div>
    </div>
    {error && <div role="alert" className="mx-auto max-w-6xl px-4 pb-3 text-sm text-red-700 dark:text-red-300"><p>{error}</p><div className="flex gap-3"><button className="min-h-11 underline" onClick={() => { setError(''); onReviewPending(); }}>مراجعة العمل غير المرسل</button><button className="min-h-11 underline" onClick={() => setError('')}>إغلاق</button></div></div>}
  </header>;
}
