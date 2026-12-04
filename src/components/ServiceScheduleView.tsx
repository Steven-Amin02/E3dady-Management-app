'use client';
import { useMutationFeedback } from '@/lib/useMutationFeedback';

import { useState, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { formatDateArabic } from '@/lib/utils';
import { ServiceSchedule } from '@/types/database';
import {
  Plus,
  Edit2,
  Trash2,
  Sparkles,
  BookOpen,
  Clock,
} from 'lucide-react';
import { Portal } from '@/components/Portal';
import { addDays, dayOfWeek, validDate } from '@/lib/serviceDate';
import { useUnsavedChanges } from '@/lib/useUnsavedChanges';

export function ServiceScheduleView() {
  const { run, isPending, error, dismiss } = useMutationFeedback();
  const {
    schedules,
    servants,
    isAdmin,
    addSchedule,
    updateSchedule,
    deleteSchedule,
    nextFridayDate
  } = useApp(s => ({ schedules: s.schedules, servants: s.servants, isAdmin: s.isAdmin, addSchedule: s.addSchedule, updateSchedule: s.updateSchedule, deleteSchedule: s.deleteSchedule, nextFridayDate: s.nextFridayDate }));

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState<ServiceSchedule | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showPast, setShowPast] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useUnsavedChanges((isModalOpen && dirty) || isPending);
  const closeForm = () => { if (isPending) return; if (dirty) setConfirmDiscard(true); else setIsModalOpen(false); };

  const [formData, setFormData] = useState({
    date: nextFridayDate,
    speaker_servant_id: '',
    speaker_servant_name: '',
    lesson_title: '',
    activity_notes: '',
  });

  const openAddModal = () => {
    setDirty(false); setConfirmDiscard(false); setFieldErrors({}); dismiss();
    setEditingSchedule(null);

    // Start with the nearest unscheduled Friday, so gaps do not silently disappear.
    let defaultDate = nextFridayDate;
    const occupiedDates = new Set(schedules.map(s => s.date));
    while (occupiedDates.has(defaultDate)) defaultDate = addDays(defaultDate, 7);

    setFormData({
      date: defaultDate,
      speaker_servant_id: '',
      speaker_servant_name: '',
      lesson_title: '',
      activity_notes: '',
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item: ServiceSchedule) => {
    setDirty(false); setConfirmDiscard(false); setFieldErrors({}); dismiss();
    setEditingSchedule(item);
    setFormData({
      date: item.date,
      speaker_servant_id: item.speaker_servant_id || '',
      speaker_servant_name: item.speaker_name || servants.find(s => s.id === item.speaker_servant_id)?.name || '',
      lesson_title: item.lesson_title,
      activity_notes: item.activity_notes || '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!validDate(formData.date)) errors.date = 'اختر تاريخ اجتماع صحيحاً.';
    else if (dayOfWeek(formData.date) !== 5) errors.date = 'يجب أن يكون موعد الاجتماع يوم الجمعة. اختر تاريخ جمعة.';
    else if (schedules.some(s => s.date === formData.date && s.id !== editingSchedule?.id)) errors.date = 'يوجد اجتماع مسجل لهذه الجمعة. عدّل الاجتماع الموجود أو اختر جمعة أخرى.';
    if (!formData.lesson_title.trim()) errors.lesson_title = 'اكتب عنوان الموضوع أو الدرس.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      document.getElementById(`schedule-${Object.keys(errors)[0]}`)?.focus();
      return;
    }
    await run(async () => {
    if (editingSchedule) {
      await updateSchedule(editingSchedule.id, {
        date: formData.date,
        speaker_servant_id: formData.speaker_servant_id || null,
        speaker_name: formData.speaker_servant_name.trim() || null,
        lesson_title: formData.lesson_title.trim(),
        activity_notes: formData.activity_notes,
      });
    } else {
      await addSchedule({
        date: formData.date,
        speaker_servant_id: formData.speaker_servant_id || null,
        speaker_name: formData.speaker_servant_name.trim() || null,
        lesson_title: formData.lesson_title.trim(),
        activity_notes: formData.activity_notes,
      });
    }

      setIsModalOpen(false);
    });
  };

  const handleDelete = async (id: string) => {
    await run(async () => {
    await deleteSchedule(id);
    setDeleteId(null);
    });
  };

  // The nearest future meeting should be visible before distant plans.
  const sortedSchedules = useMemo(() => {
    const upcoming = schedules.filter(s => s.date >= nextFridayDate).sort((a, b) => a.date.localeCompare(b.date));
    const past = showPast ? schedules.filter(s => s.date < nextFridayDate).sort((a, b) => b.date.localeCompare(a.date)) : [];
    return [...upcoming, ...past];
  }, [schedules, nextFridayDate, showPast]);
  const pastCount = schedules.filter(s => s.date < nextFridayDate).length;

  // Accurately identify the immediate upcoming schedule (on or closest after nextFridayDate)
  const nextScheduleId = useMemo(() => {
    const upcoming = [...schedules]
      .filter((s) => s.date >= nextFridayDate)
      .sort((a, b) => a.date.localeCompare(b.date))[0];
    return upcoming?.id || null;
  }, [schedules, nextFridayDate]);

  return (
    <div className="space-y-4 pb-24 animate-fade-in">
      {error && <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}<button className="min-h-11 mr-2 underline" onClick={dismiss}>إغلاق</button></p>}
      {/* Top Banner */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-black text-slate-900 dark:text-slate-100 font-cairo">
              جدول الخدمة السنوي
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 text-sm font-bold font-cairo">
              {schedules.length} موضوع
            </span>
          </div>
          <p className="text-sm text-slate-500 font-tajawal mt-0.5">
            توزيع موضوعات الاجتماع الأسبوعية والمتكلم والأنشطة الروحية
          </p>
        </div>

        {/* Admin Add Schedule Button */}
        {isAdmin ? (
          <button
            onClick={openAddModal}
            className="min-h-11 flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-2xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-bold transition-all shadow-md shadow-amber-600/20 active:scale-95 self-start sm:self-auto"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة موضوع جديد بالجدول</span>
          </button>
        ) : (
          <div className="text-xs text-slate-600 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-sky-500" />
            <span>عرض فقط (التعديل متاح لأمين الخدمة)</span>
          </div>
        )}
      </div>
      {!nextScheduleId && <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"><h3 className="font-bold">لا يوجد اجتماع قادم في الجدول</h3><p className="mt-1">{isAdmin ? 'أضف موعد الجمعة القادمة وحدد الموضوع. يمكنك اختيار المتكلم لاحقاً.' : 'لم تُحدد موضوعات الاجتماعات القادمة بعد. تواصل مع أمين الخدمة.'}</p></div>}
      {pastCount > 0 && <button onClick={() => setShowPast(value => !value)} aria-expanded={showPast} aria-controls="schedule-list" className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-bold text-slate-700 dark:border-slate-600 dark:text-slate-200">{showPast ? 'إخفاء الاجتماعات السابقة' : `عرض الاجتماعات السابقة (${pastCount})`}</button>}

      {/* Rota List */}
      <div id="schedule-list" className="space-y-3">
        {sortedSchedules.map((item) => {
          const speaker = servants.find((s) => s.id === item.speaker_servant_id);
          const isNext = item.id === nextScheduleId;

          return (
            <div
              key={item.id}
              className={`p-4 rounded-3xl border transition-all duration-200 relative ${
                isNext
                  ? 'bg-gradient-to-r from-amber-50/70 to-sky-50/70 dark:from-amber-950/20 dark:to-sky-950/20 border-amber-300 dark:border-amber-700/60 shadow-md ring-1 ring-amber-400/30'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs hover:shadow-sm'
              }`}
            >
              {/* Upcoming Badge */}
              {isNext && (
                <div className="absolute -top-2.5 right-6 px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-white text-xs font-black shadow-md flex items-center gap-1 font-cairo">
                  <Sparkles className="w-3 h-3" />
                  <span>الاجتماع القادم</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1.5 flex-1">
                  {/* Date & Week */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-sky-700 dark:text-sky-300 bg-sky-100/80 dark:bg-sky-950 px-2.5 py-0.5 rounded-lg border border-sky-200/50 dark:border-sky-800/40">
                      {formatDateArabic(item.date)}
                    </span>
                    <span className="text-xs text-slate-600 font-mono" dir="ltr">
                      {item.date}
                    </span>
                  </div>

                  {/* Title / Topic */}
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-cairo flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>{item.lesson_title}</span>
                  </h3>

                  {/* Speaker Servant */}
                  <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300 font-tajawal">
                    <span className="text-slate-600">الخادم المتكلم:</span>
                    <span className="font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-md">
                      {item.speaker_name || speaker?.name || 'غير محدد بعد'}
                    </span>
                  </div>

                  {/* Activity & Hymn notes */}
                  {item.activity_notes && (
                    <div className="mt-2 text-sm text-slate-500 dark:text-slate-400 font-tajawal bg-slate-50 dark:bg-slate-800/50 p-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        النشاط / الفقرات:{' '}
                      </span>
                      {item.activity_notes}
                    </div>
                  )}
                </div>

                {/* Admin controls */}
                {isAdmin && (
                  <div className="flex items-center gap-1 self-end sm:self-center border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 dark:border-slate-800">
                    <button
                      onClick={() => openEditModal(item)}
                      className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl text-slate-500 hover:text-sky-600 hover:bg-sky-50 dark:hover:bg-slate-800 transition-colors"
                      title="تعديل هذا الموضوع"
                      aria-label={`تعديل اجتماع ${item.date}: ${item.lesson_title}`}
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => { dismiss(); setDeleteId(item.id); }}
                      className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl text-slate-600 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-slate-800 transition-colors"
                      title="حذف هذا الموضوع"
                      aria-label={`حذف اجتماع ${item.date}: ${item.lesson_title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Add / Edit Schedule */}
      {isModalOpen && (
        <Portal onClose={closeForm}>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col my-auto max-h-[calc(100dvh-2rem)] overflow-hidden">
              <div className="flex items-center justify-between p-5 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-cairo">
                  {editingSchedule ? 'تعديل موعد الاجتماع' : 'إضافة موعد جديد لجدول الخدمة'}
                </h3>
                <button
                  type="button"
                  onClick={closeForm} disabled={isPending} aria-label="إغلاق نموذج الاجتماع"
                  className="min-h-11 w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:bg-slate-200 transition-colors"
                >
                  ✕
                </button>
              </div>

              <form noValidate onSubmit={handleSubmit} onChange={() => setDirty(true)} className="flex flex-col flex-1 overflow-hidden">
                <div className="p-5 overflow-y-auto space-y-3.5">
                  {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
                  <div>
                    <label htmlFor="schedule-date" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                      تاريخ الجمعة *
                    </label>
                    <input
                      id="schedule-date" disabled={isPending} aria-invalid={!!fieldErrors.date} aria-describedby={fieldErrors.date ? 'schedule-date-error' : undefined}
                      type="date"
                      required
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                    {fieldErrors.date && <p id="schedule-date-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.date}</p>}
                  </div>

                  <div>
                    <label htmlFor="schedule-lesson_title" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                      عنوان الموضوع / الدرس الروحي *
                    </label>
                    <input
                      id="schedule-lesson_title" disabled={isPending} aria-invalid={!!fieldErrors.lesson_title} aria-describedby={fieldErrors.lesson_title ? 'schedule-title-error' : undefined}
                      type="text"
                      required
                      placeholder="مثال: كيف أختار صديقي الحقيقي؟"
                      value={formData.lesson_title}
                      onChange={(e) => setFormData({ ...formData, lesson_title: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                    />
                    {fieldErrors.lesson_title && <p id="schedule-title-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.lesson_title}</p>}
                  </div>

                  <div>
                    <label htmlFor="schedule-speaker" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                      الخادم المتكلم (اختياري)
                    </label>
                    <input
                      id="schedule-speaker" disabled={isPending}
                      type="text"
                      list="schedule-servants"
                      value={formData.speaker_servant_name}
                      placeholder="اكتب اسم الخادم المسؤول"
                      onChange={(e) => {
                        const name = e.target.value;
                        const servant = servants.find(s => s.name.trim() === name.trim());
                        setFormData({
                          ...formData,
                          speaker_servant_name: name,
                          speaker_servant_id: servant?.id || '',
                        });
                      }}
                      className="min-h-11 w-full px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      aria-describedby="schedule-servant-help"
                    />
                    <datalist id="schedule-servants">
                      {servants.map((s) => <option key={s.id} value={s.name} />)}
                    </datalist>
                    <p id="schedule-servant-help" className="mt-1 text-xs text-slate-500">
                      اكتب اسم أي خادم أو اختر من الاقتراحات. يمكنك تركه فارغاً حتى يتحدد المتكلم.
                    </p>
                  </div>

                  <div>
                    <label htmlFor="schedule-activities" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1">
                      فقرات إضافية / مسابقات / ألعاب (اختياري)
                    </label>
                    <textarea
                      id="schedule-activities" disabled={isPending}
                      rows={3}
                      placeholder="ورشة عمل، تدريب ترنيمة جديدة، دوري كرة..."
                      value={formData.activity_notes}
                      onChange={(e) => setFormData({ ...formData, activity_notes: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:ring-2 focus:ring-amber-500 focus:outline-none font-tajawal resize-none"
                    />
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
                    className="min-h-11 px-5 py-2.5 rounded-2xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-bold transition-all shadow-md shadow-amber-600/20 active:scale-95"
                  >
                    {isPending ? 'جارٍ الحفظ…' : editingSchedule ? 'حفظ التعديلات' : 'إضافة للجدول'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Portal>
      )}

      {/* Delete Confirmation Modal */}
      {deleteId && (
        <Portal onClose={() => { if (!isPending) setDeleteId(null); }}>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl text-center space-y-3 my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto">
              <div className="w-12 h-12 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-600 mx-auto flex items-center justify-center text-xl">
                ⚠️
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-cairo">
                حذف اجتماع {schedules.find(s => s.id === deleteId)?.date} من الجدول؟
              </h4>
              <p className="text-sm text-slate-500 font-tajawal">
                سيتم مسح موضوع «{schedules.find(s => s.id === deleteId)?.lesson_title}» وفقراته من الخطة السنوية. لا تتغير سجلات الحضور.
              </p>
              {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteId(null)} disabled={isPending}
                  className="min-h-11 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(deleteId)} disabled={isPending}
                  className="min-h-11 px-4 py-2.5 rounded-2xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-bold shadow-md shadow-rose-600/20 active:scale-95 transition-all"
                >
                  {isPending ? 'جارٍ الحذف…' : 'تأكيد الحذف'}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
    </div>
  );
}
