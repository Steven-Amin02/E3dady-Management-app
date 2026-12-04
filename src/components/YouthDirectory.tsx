'use client';
import { useMutationFeedback } from '@/lib/useMutationFeedback';

import { useEffect, useState, useMemo, useRef, type FormEvent } from 'react';
import { useApp } from '@/context/AppContext';
import { YouthFollowUpActions } from '@/components/DailySingleFollowUpCard';
import { isValidEgyptianMobile, normalizeEgyptianMobile } from '@/lib/contactPresentation';
import { useUrlState } from '@/lib/useUrlState';
import { useUnsavedChanges } from '@/lib/useUnsavedChanges';
import { validDate } from '@/lib/serviceDate';
import { birthDateError, formatBirthDate } from '@/lib/birthdate';
import { normalizeArabic } from '@/lib/arabicUtils';
import { SchoolYear, Youth } from '@/types/database';
import {
  Search,
  Edit2,
  Archive,
  RotateCcw,
  UserPlus,
  ShieldCheck,
} from 'lucide-react';
import { Portal } from '@/components/Portal';

export function YouthDirectory() {
  const { run, isPending, error, dismiss } = useMutationFeedback();
  const {
    youth: allYouth,
    today,
    isAdmin,
    servants,
    addYouth,
    updateYouth,
    deleteYouth,
    restoreYouth,
    currentServant,
    getYouthWithDetails,
      } = useApp(s => ({ youth: s.youth, today: s.today, isAdmin: s.isAdmin, servants: s.servants, currentServant: s.currentServant, addYouth: s.addYouth, updateYouth: s.updateYouth, deleteYouth: s.deleteYouth, restoreYouth: s.restoreYouth, getYouthWithDetails: s.getYouthWithDetails, attendance: s.attendance }));

  const [view, setView] = useUrlState('directoryView', 'active');
  const [focusedYouthId, setFocusedYouthId] = useUrlState('youthId', '');
  const focusedYouth = allYouth.find(y => y.id === focusedYouthId);
  const effectiveView = focusedYouth ? (focusedYouth.left_on && focusedYouth.left_on <= today ? 'archived' : 'active') : view;
  const youth = useMemo(() => allYouth.filter(y => effectiveView === 'archived' ? !!y.left_on && y.left_on <= today : !y.left_on || y.left_on > today), [allYouth, today, effectiveView]);

  const [searchQuery, setSearchQuery] = useUrlState('directorySearch', '');
  const [selectedYear, setSelectedYear] = useUrlState('directoryYear', 'all');
  const [selectedServantId, setSelectedServantId] = useUrlState('directoryServant', 'all');
  const [quickFilter, setQuickFilter] = useUrlState('directoryNeeds', 'all');

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingYouth, setEditingYouth] = useState<Youth | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [restoreConfirmId, setRestoreConfirmId] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const birthDateInput = useRef<HTMLInputElement>(null);
  useUnsavedChanges((isModalOpen && dirty) || isPending);
  const closeForm = () => { if (isPending) return; if (dirty) setConfirmDiscard(true); else setIsModalOpen(false); };

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    school_year: '1st Prep' as SchoolYear,
    assigned_servant_id: '',
    notes: '',
    joined_on: '',
    birth_date: '',
  });

  const openAddModal = () => {
    setDirty(false); setConfirmDiscard(false); setFieldErrors({}); dismiss();
    setEditingYouth(null);
    setFormData({
      name: '',
      phone: '',
      school_year: '1st Prep',
      assigned_servant_id: '',
      notes: '',
      joined_on: today,
      birth_date: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: Youth) => {
    setDirty(false); setConfirmDiscard(false); setFieldErrors({}); dismiss();
    setEditingYouth(item);
    setFormData({
      name: item.name,
      phone: item.phone,
      school_year: item.school_year,
      assigned_servant_id: item.assigned_servant_id || '',
      notes: item.notes || '',
      joined_on: item.joined_on || '',
      birth_date: item.birth_date || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!formData.name.trim()) errors.name = 'اكتب اسم المخدوم.';
    if (formData.phone.trim() && !isValidEgyptianMobile(formData.phone)) errors.phone = 'اكتب رقم موبايل مصري صحيحاً مثل 01012345678 أو +201012345678، أو اتركه فارغاً إذا كان غير متوفر.';
    if (formData.joined_on && !validDate(formData.joined_on)) errors.joined_on = 'اختر تاريخ انضمام صحيحاً أو اتركه فارغاً.';
    const invalidBirthDate = birthDateInput.current?.validity.badInput
      ? 'أكمل تاريخ الميلاد أو امسحه بالكامل إذا كان غير معروف.'
      : birthDateError(formData.birth_date, today);
    if (invalidBirthDate) errors.birth_date = invalidBirthDate;
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      document.getElementById(`youth-${Object.keys(errors)[0]}`)?.focus();
      return;
    }
    const normalizedPhone = normalizeEgyptianMobile(formData.phone);
    const phone = normalizedPhone ? `0${normalizedPhone.slice(2)}` : '';

    await run(async () => {
    if (editingYouth) {
      await updateYouth(editingYouth.id, {
        name: formData.name.trim(),
        phone,
        school_year: formData.school_year,
        assigned_servant_id: formData.assigned_servant_id || null,
        notes: formData.notes,
        joined_on: formData.joined_on || null,
        birth_date: formData.birth_date || null,
      });
    } else {
      await addYouth({
        name: formData.name.trim(),
        phone,
        school_year: formData.school_year,
        assigned_servant_id: formData.assigned_servant_id || null,
        notes: formData.notes,
        joined_on: formData.joined_on || null,
        birth_date: formData.birth_date || null,
      });
    }

      setIsModalOpen(false);
    });
  };

  const handleDelete = async (id: string) => {
    await run(async () => {
    await deleteYouth(id);
    setDeleteConfirmId(null);
    });
  };

  // Filtered Youth
  const filteredYouth = useMemo(() => {
    return youth
      .filter((y) => {
        // A direct link from follow-up must reveal the person even when old filters are retained.
        if (focusedYouthId) return y.id === focusedYouthId;
        const matchesSearch =
          !searchQuery ||
          normalizeArabic(y.name).includes(normalizeArabic(searchQuery)) ||
          y.phone.includes(searchQuery);
        const matchesYear = selectedYear === 'all' || y.school_year === selectedYear;
        const matchesServant =
          selectedServantId === 'all' || y.assigned_servant_id === selectedServantId;
        const matchesQuick = quickFilter === 'mine' ? y.assigned_servant_id === currentServant?.id : quickFilter === 'unassigned' ? !y.assigned_servant_id : quickFilter === 'missingPhone' ? !isValidEgyptianMobile(y.phone) : true;
        return matchesSearch && matchesYear && matchesServant && matchesQuick;
      }).map(getYouthWithDetails);
  }, [youth, focusedYouthId, searchQuery, selectedYear, selectedServantId, quickFilter, currentServant, getYouthWithDetails]);

  useEffect(() => {
    if (!focusedYouthId) return;
    const card = document.getElementById(`youth-card-${focusedYouthId}`);
    card?.scrollIntoView({ block: 'center' });
    card?.focus({ preventScroll: true });
  }, [focusedYouthId, focusedYouth?.id]);

  const hasFilters = !!searchQuery || selectedYear !== 'all' || selectedServantId !== 'all' || quickFilter !== 'all';
  const resetFilters = () => { setFocusedYouthId(''); setSearchQuery(''); setSelectedYear('all'); setSelectedServantId('all'); setQuickFilter('all'); };

  return (
    <div className="space-y-4 pb-24 animate-fade-in">
      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}<button className="min-h-11 mr-2 underline" onClick={dismiss}>إغلاق</button></p>}
      <p className="text-sm text-slate-500">نسب الحضور في الدليل تخص السجلات المحملة من العام الدراسي الحالي. تصنيف المتابعة يراجع آخر ١٢ جمعة.</p>
      {/* Top Header Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-black text-slate-900 dark:text-slate-100 font-cairo">
              دليل مخدومي إعدادي
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 text-sm font-bold font-cairo">
              {youth.length} مخدوم
            </span>
          </div>
          <p className="text-sm text-slate-500 font-tajawal mt-0.5">
            إدارة بيانات المخدومين وتوزيعهم على فريق الخدمة
          </p>
        </div>

        {/* Add Youth Button */}
        <button
          onClick={openAddModal}
          className="min-h-11 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold transition-all shadow-md shadow-sky-600/20 active:scale-95 self-start sm:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          <span>إضافة مخدوم جديد</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="space-y-3 bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        {focusedYouthId && <div className="rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-100"><p>{focusedYouth ? `عرض بيانات ${focusedYouth.name}. يمكنك تعديل رقم التواصل من زر تعديل البيانات.` : 'لم يعد هذا المخدوم متاحاً في الدليل.'}</p><button onClick={() => setFocusedYouthId('')} className="mt-2 min-h-11 rounded-xl border border-sky-700 px-3 font-bold dark:border-sky-300">العودة لنتائج الدليل المحفوظة</button></div>}
        <div className="flex gap-2" aria-label="حالة السجل">
          {(['active', 'archived'] as const).map(value => <button key={value} aria-pressed={effectiveView === value} onClick={() => { setFocusedYouthId(''); setView(value); }} className={`min-h-11 rounded-xl border px-4 py-2 text-sm font-bold ${effectiveView === value ? 'border-sky-700 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-100' : 'border-slate-300 dark:border-slate-600'}`}>{value === 'active' ? 'النشطون' : 'الأرشيف'}</button>)}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Search Input */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-600 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              aria-label="البحث بالاسم أو رقم الهاتف"
              type="text"
              placeholder="ابحث بالاسم أو الموبايل..."
              value={searchQuery}
              onChange={(e) => { setFocusedYouthId(''); setSearchQuery(e.target.value); }}
              className="min-h-11 w-full pr-9 pl-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          {/* School Year Filter */}
          <div>
            <select
              aria-label="تصفية حسب السنة الدراسية"
              value={selectedYear}
              onChange={(e) => { setFocusedYouthId(''); setSelectedYear(e.target.value as SchoolYear | 'all'); }}
              className="min-h-11 w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="all">كل الفصول الدراسية</option>
              <option value="1st Prep">أولى إعدادي (1st Prep)</option>
              <option value="2nd Prep">ثانية إعدادي (2nd Prep)</option>
              <option value="3rd Prep">ثالثة إعدادي (3rd Prep)</option>
            </select>
          </div>

          {/* Assigned Servant Filter */}
          <div>
            <select
              aria-label="تصفية حسب الخادم الراعي"
              value={selectedServantId}
              onChange={(e) => { setFocusedYouthId(''); setSelectedServantId(e.target.value); }}
              className="min-h-11 w-full px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="all">تصفية بحسب الخادم الراعي (الكل)</option>
              {servants.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2" aria-label="فلاتر سريعة">{[['all', 'الكل'], ['mine', 'المسندون لي'], ['unassigned', 'بدون خادم'], ['missingPhone', 'رقم هاتف غير متوفر']].map(([value, label]) => <button key={value} aria-pressed={quickFilter === value} onClick={() => { setFocusedYouthId(''); setQuickFilter(value); }} className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-bold ${quickFilter === value ? 'border-sky-700 bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-100' : 'border-slate-300 dark:border-slate-600'}`}>{label}</button>)}</div>
        <div className="flex items-center justify-between gap-2"><p aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">عرض {filteredYouth.length} من {youth.length} {effectiveView === 'archived' ? 'في الأرشيف' : 'مخدوم نشط'}</p>{hasFilters && <button onClick={resetFilters} className="min-h-11 px-3 text-sm font-bold text-sky-800 underline dark:text-sky-300">مسح الفلاتر</button>}</div>
      </div>

      {filteredYouth.length === 0 && <div className="rounded-3xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-600"><h3 className="font-bold">{hasFilters ? 'لا توجد نتائج تطابق الفلاتر' : effectiveView === 'archived' ? 'لا توجد سجلات مؤرشفة' : 'لا يوجد مخدومون في الدليل بعد'}</h3><p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{hasFilters ? 'جرّب تغيير الاسم أو السنة أو الخادم.' : effectiveView === 'archived' ? 'تظهر هنا السجلات المؤرشفة مع إمكانية استعادتها بواسطة أمين الخدمة.' : 'أضف أول مخدوم لبدء تسجيل الحضور والمتابعة.'}</p>{hasFilters && <button onClick={resetFilters} className="min-h-11 mt-4 rounded-xl border px-4 py-2 font-bold">عرض كل النتائج</button>}</div>}
      {/* Youth Directory Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredYouth.map((member) => {
          const servant = servants.find((s) => s.id === member.assigned_servant_id);

          return (
            <div
              key={member.id}
              id={`youth-card-${member.id}`} tabIndex={focusedYouthId === member.id ? -1 : undefined} aria-label={`بيانات ${member.name}`}
              className="bg-white dark:bg-slate-900 rounded-3xl p-4 border border-slate-200 dark:border-slate-800 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-3 group"
            >
              <div>
                {/* Header row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 font-bold flex items-center justify-center text-sm shadow-inner">
                      {member.name.charAt(0)}
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-cairo">
                        {member.name}
                      </h4>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-xs px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold">
                          {member.school_year === '1st Prep'
                            ? 'أولى إعدادي'
                            : member.school_year === '2nd Prep'
                            ? 'ثانية إعدادي'
                            : 'ثالثة إعدادي'}
                        </span>
                        <span className="text-xs text-slate-500 font-mono" dir="ltr">
                          {member.phone || 'رقم الهاتف غير متوفر'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Actions: Edit & Delete */}
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditModal(member)}
                      className="min-h-11 min-w-11 flex items-center justify-center p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 hover:text-sky-600 transition-colors"
                      title="تعديل البيانات"
                      aria-label={`تعديل بيانات ${member.name}`}
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && <button
                      disabled={isPending} onClick={() => { dismiss(); if (effectiveView === 'archived') setRestoreConfirmId(member.id); else setDeleteConfirmId(member.id); }}
                      className="min-h-11 min-w-11 flex items-center justify-center p-1.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950 text-slate-600 hover:text-rose-600 transition-colors"
                      title={effectiveView === 'archived' ? 'استعادة المخدوم' : 'أرشفة المخدوم مع الاحتفاظ بالسجل'}
                      aria-label={`${effectiveView === 'archived' ? 'استعادة' : 'أرشفة'} ${member.name}`}
                    >
                      {effectiveView === 'archived' ? <RotateCcw className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                    </button>}
                  </div>
                </div>

                {/* Assigned Servant & Attendance Metric */}
                <div className="mt-3 p-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-sm font-tajawal">
                  <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                    <ShieldCheck className="w-4 h-4 text-sky-600" />
                    <span>الخادم المسند:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {servant ? servant.name : 'غير محدد'}
                    </span>
                  </div>

                  <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold">
                    {member.total_sessions ? `حضور ${member.attendance_rate}%` : 'لا يوجد حضور مسجل'}
                  </span>
                </div>

                <p className="mt-3 px-1 text-sm text-slate-600 dark:text-slate-300">
                  تاريخ الميلاد: {member.birth_date ? <time dateTime={member.birth_date}>{formatBirthDate(member.birth_date)}</time> : 'غير مسجل'}
                </p>

                {/* Pastoral Notes */}
                {member.notes && (
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400 font-tajawal line-clamp-2 px-1">
                    ملاحظات مشتركة مع فريق الخدمة: {member.notes}
                  </p>
                )}
              </div>

              {/* Direct Communications Bottom Bar */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">{member.present_sessions || 0} حضور من {member.total_sessions || 0} جمعة{effectiveView === 'archived' && <> · مؤرشف منذ <span dir="ltr">{member.left_on}</span></>}</p>
                {effectiveView !== 'archived' && <YouthFollowUpActions youth={member} compact onNavigateYouth={() => openEditModal(member)} />}
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit Youth Modal */}
      {isModalOpen && (
        <Portal onClose={closeForm}>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col my-auto max-h-[calc(100dvh-2rem)] overflow-hidden">
              <div className="flex items-center justify-between p-5 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-cairo">
                  {editingYouth ? 'تعديل بيانات المخدوم' : 'إضافة مخدوم جديد للخدمة'}
                </h3>
                <button
                  type="button"
                  onClick={closeForm} disabled={isPending} aria-label="إغلاق نموذج المخدوم"
                  className="min-h-11 w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:bg-slate-200 transition-colors"
                >
                  ✕
                </button>
              </div>

              <form noValidate onSubmit={handleSubmit} onChange={() => setDirty(true)} className="flex flex-col flex-1 overflow-hidden">
                <div className="p-5 overflow-y-auto space-y-3.5">
                  {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
                  <div>
                    <label htmlFor="youth-name" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                      الاسم ثلاثي أو رباعي *
                    </label>
                    <input
                      id="youth-name" autoComplete="name" aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name ? 'youth-name-error' : undefined} disabled={isPending}
                      type="text"
                      required
                      placeholder="مثال: كيرلس مينا فؤاد"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
                    />
                    {fieldErrors.name && <p id="youth-name-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.name}</p>}
                  </div>

                  <div>
                    <label htmlFor="youth-phone" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                      رقم الموبايل (اختياري)
                    </label>
                    <input
                      type="tel"
                      id="youth-phone" autoComplete="tel" inputMode="tel" aria-invalid={!!fieldErrors.phone} aria-describedby="youth-phone-help youth-phone-error" disabled={isPending}
                      dir="ltr"
                      placeholder="012XXXXXXXX"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-right font-mono focus:ring-2 focus:ring-sky-500 focus:outline-none"
                    />
                    <p id="youth-phone-help" className="mt-1 text-sm text-slate-600 dark:text-slate-300">اتركه فارغاً إذا كان غير متوفر. يمكن تسجيل رقم ولي الأمر المستخدم للتواصل.</p>
                    {fieldErrors.phone && <p id="youth-phone-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.phone}</p>}
                  </div>

                  <div>
                    <label htmlFor="youth-birth_date" className="mb-1 block text-sm font-bold text-slate-700 dark:text-slate-300">تاريخ الميلاد (اختياري)</label>
                    <input ref={birthDateInput} id="youth-birth_date" name="birth_date" type="date" autoComplete="bday" max={today} disabled={isPending}
                      value={formData.birth_date} onChange={e => { setFormData({ ...formData, birth_date: e.target.value }); setFieldErrors(previous => ({ ...previous, birth_date: '' })); }}
                      aria-invalid={!!fieldErrors.birth_date} aria-describedby={`youth-birth_date-help${fieldErrors.birth_date ? ' youth-birth_date-error' : ''}`}
                      className="form-control" />
                    <p id="youth-birth_date-help" className="mt-1 text-sm text-slate-600 dark:text-slate-300">اتركه فارغاً إذا كان غير معروف. يمكنك إضافته أو تصحيحه لاحقاً.</p>
                    {fieldErrors.birth_date && <p id="youth-birth_date-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.birth_date}</p>}
                  </div>

                  <label className="block text-sm">تاريخ الانضمام (اتركه فارغاً إذا كان غير معروف)
                    <input id="youth-joined_on" type="date" disabled={isPending} aria-invalid={!!fieldErrors.joined_on} value={formData.joined_on} onChange={e => setFormData({ ...formData, joined_on: e.target.value })} className="min-h-11 mt-1 block rounded-xl border p-2 dark:bg-slate-800" />
                    {fieldErrors.joined_on && <span role="alert" className="mt-1 block text-sm text-red-700 dark:text-red-300">{fieldErrors.joined_on}</span>}
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="youth-year" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                        السنة الدراسية
                      </label>
                      <select
                        id="youth-year" disabled={isPending}
                        value={formData.school_year}
                        onChange={(e) =>
                          setFormData({ ...formData, school_year: e.target.value as SchoolYear })
                        }
                        className="min-h-11 w-full px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
                      >
                        <option value="1st Prep">أولى إعدادي</option>
                        <option value="2nd Prep">ثانية إعدادي</option>
                        <option value="3rd Prep">ثالثة إعدادي</option>
                      </select>
                    </div>

                    <div>
                      <label htmlFor="youth-servant" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                        الخادم الراعي
                      </label>
                      <select
                        id="youth-servant" disabled={isPending}
                        value={formData.assigned_servant_id}
                        onChange={(e) =>
                          setFormData({ ...formData, assigned_servant_id: e.target.value })
                        }
                        className="min-h-11 w-full px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none"
                      >
                        <option value="">بدون تخصيص</option>
                        {servants.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="youth-notes" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                      ملاحظات مشتركة مع فريق الخدمة (اختياري)
                    </label>
                    <textarea
                      id="youth-notes" disabled={isPending} aria-describedby="youth-notes-help"
                      rows={3}
                      placeholder="ملاحظات المتابعة، الهوايات، الحالة الروحية أو الدراسية..."
                      value={formData.notes}
                      onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-sky-500 focus:outline-none font-tajawal resize-none"
                    />
                    <p id="youth-notes-help" className="mt-1 text-sm text-slate-600 dark:text-slate-300">يمكن لفريق الخدمة الاطلاع على هذه الملاحظات.</p>
                  </div>
                </div>

                {confirmDiscard && <div role="alert" className="mx-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p>لديك تعديلات لم تُحفظ. هل تريد تجاهلها؟</p><div className="mt-2 flex gap-2"><button type="button" className="min-h-11 rounded-xl border border-amber-700 px-3 font-bold" onClick={() => setConfirmDiscard(false)}>متابعة التعديل</button><button type="button" className="min-h-11 rounded-xl bg-red-700 px-3 font-bold text-white" onClick={() => setIsModalOpen(false)}>تجاهل وإغلاق</button></div></div>}
                <div className="flex items-center justify-end gap-2 p-4 pt-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 shrink-0">
                  <button
                    type="button"
                    onClick={closeForm} disabled={isPending}
                    className="min-h-11 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 transition-colors"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit" disabled={isPending}
                    className="min-h-11 px-5 py-2.5 rounded-2xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold transition-all shadow-md shadow-sky-600/20 active:scale-95"
                  >
                    {isPending ? 'جارٍ الحفظ…' : editingYouth ? 'حفظ التعديلات' : 'إضافة المخدوم'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Portal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <Portal onClose={() => { if (!isPending) setDeleteConfirmId(null); }}>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl text-center space-y-3 my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto">
              <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-600 mx-auto flex items-center justify-center text-xl">
                ⚠️
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-cairo">
                أرشفة {allYouth.find(y => y.id === deleteConfirmId)?.name}؟
              </h4>
              <p className="text-sm text-slate-500 font-tajawal">
                سيتوقف ظهوره في القائمة الحالية مع الاحتفاظ بسجلات الحضور والافتقاد السابقة. يمكنك استعادته من الأرشيف.
              </p>
              {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteConfirmId(null)} disabled={isPending}
                  className="min-h-11 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(deleteConfirmId)} disabled={isPending}
                  className="min-h-11 px-4 py-2.5 rounded-2xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-bold shadow-md shadow-rose-600/20 active:scale-95 transition-all"
                >
                  {isPending ? 'جارٍ الأرشفة…' : 'تأكيد الأرشفة'}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
      {restoreConfirmId && <Portal onClose={() => { if (!isPending) setRestoreConfirmId(null); }}><div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"><div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 dark:bg-slate-900"><h3 className="text-base font-bold">استعادة {allYouth.find(y => y.id === restoreConfirmId)?.name}؟</h3><p className="text-sm text-slate-700 dark:text-slate-200">سيعود إلى القائمة النشطة بنفس بياناته وسجلاته السابقة. راجع السنة الدراسية والخادم الراعي بعد الاستعادة.</p>{error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}<div className="flex justify-end gap-2"><button disabled={isPending} onClick={() => setRestoreConfirmId(null)} className="min-h-11 rounded-xl border px-4 py-2 font-bold">إلغاء</button><button disabled={isPending} onClick={() => void run(async () => { await restoreYouth(restoreConfirmId); setRestoreConfirmId(null); })} className="min-h-11 rounded-xl bg-sky-700 px-4 py-2 font-bold text-white hover:bg-sky-800 disabled:opacity-50">{isPending ? 'جارٍ الاستعادة…' : 'استعادة المخدوم'}</button></div></div></div></Portal>}
    </div>
  );
}
