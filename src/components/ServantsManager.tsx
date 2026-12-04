'use client';
import { useMutationFeedback } from '@/lib/useMutationFeedback';

import { useState, useMemo } from 'react';
import { useApp } from '@/context/AppContext';
import { Servant, ServantRole } from '@/types/database';
import { CrossIcon } from '@/components/CrossIcon';
import {
  UserPlus,
  Phone,
  MessageCircle,
  Edit2,
  Trash2,
  Users,
  Info,
} from 'lucide-react';
import { Portal } from '@/components/Portal';
import { isValidEgyptianMobile, normalizeEgyptianMobile } from '@/lib/contactPresentation';
import { academicYearStart } from '@/lib/serviceDate';
import { useUnsavedChanges } from '@/lib/useUnsavedChanges';

export function ServantsManager() {
  const { run, isPending, error, dismiss } = useMutationFeedback();
  const {
    servants,
    youth,
    currentServant,
    isAdmin,
    addServant,
    updateServant,
    deleteServant,
    promoteAcademicYear,
    getServantDeletionBlockers,
    today,
  } = useApp(s => ({ servants: s.servants, youth: s.youth, currentServant: s.currentServant, isAdmin: s.isAdmin, addServant: s.addServant, updateServant: s.updateServant, deleteServant: s.deleteServant, promoteAcademicYear: s.promoteAcademicYear, getServantDeletionBlockers: s.getServantDeletionBlockers, today: s.today }));

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingServant, setEditingServant] = useState<Servant | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [showPromotion, setShowPromotion] = useState(false);
  const [promotionConfirmed, setPromotionConfirmed] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  useUnsavedChanges((isModalOpen && dirty) || isPending);
  const closeForm = () => { if (isPending) return; if (dirty) setConfirmDiscard(true); else setIsModalOpen(false); };
  const yearStart = academicYearStart(today);
  // Matches promote_academic_year(): only continuing records without a history row for this academic year.
  const promotionPreview = useMemo(() => youth.filter(y => (!y.left_on || y.left_on > yearStart) && (!y.joined_on || y.joined_on < yearStart) && !y.school_year_history?.[yearStart]), [youth, yearStart]);
  const deletionBlockers = deleteId ? getServantDeletionBlockers(deleteId) : null;
  const cannotDelete = !!deletionBlockers && (deletionBlockers.isCurrentUser || deletionBlockers.lastAdmin || deletionBlockers.followUps > 0 || deletionBlockers.tasks > 0);
  const [formData, setFormData] = useState<{ name: string; phone: string; role: ServantRole }>({
    name: '', phone: '', role: 'servant',
  });

  const openAddModal = () => {
    setDirty(false); setConfirmDiscard(false); setFieldErrors({}); dismiss();
    setEditingServant(null);
    setFormData({ name: '', phone: '', role: 'servant' });
    setIsModalOpen(true);
  };

  const openEditModal = (item: Servant) => {
    setDirty(false); setConfirmDiscard(false); setFieldErrors({}); dismiss();
    setEditingServant(item);
    setFormData({ name: item.name, phone: item.phone, role: item.role });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (!formData.name.trim()) errors.name = 'اكتب اسم الخادم.';
    if (formData.phone.trim() && !isValidEgyptianMobile(formData.phone)) errors.phone = 'اكتب رقم موبايل مصري صحيحاً مثل 01012345678 أو اتركه فارغاً إذا كان غير متوفر.';
    if (editingServant?.role === 'admin' && formData.role !== 'admin' && !servants.some(s => s.id !== editingServant.id && s.role === 'admin' && s.auth_user_id)) errors.role = 'لا يمكن تغيير دور آخر أمين خدمة مرتبط بحساب. اربط أمين خدمة آخر أولاً.';
    setFieldErrors(errors);
    if (Object.keys(errors).length) {
      document.getElementById(`servant-${Object.keys(errors)[0]}`)?.focus();
      return;
    }
    const phone = normalizeEgyptianMobile(formData.phone);
    const payload = { ...formData, name: formData.name.trim(), phone: phone ? `0${phone.slice(2)}` : '' };
    await run(async () => {
    if (editingServant) {
      await updateServant(editingServant.id, payload);
    } else {
      await addServant(payload);
    }
      setIsModalOpen(false);
    });
  };

  const handleDelete = async (id: string) => {
    if (cannotDelete) return;
    await run(async () => {
    await deleteServant(id);
    setDeleteId(null);
    });
  };

  const getWhatsAppLink = (phone: string, name: string) => {
    const clean = normalizeEgyptianMobile(phone);
    const msg = `مساء الخير يا ${name} الغالي 🕊️✨ تواصل خاص بخدمة إعدادي`;
    return `https://wa.me/${clean}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="space-y-4 pb-24 animate-fade-in">

      {error && <p role="alert" className="fixed top-20 left-4 right-4 z-[100] rounded-xl bg-red-100 p-3 text-sm text-red-900">{error}<button className="min-h-11 mr-2 underline" onClick={dismiss}>إغلاق</button></p>}
      {isAdmin && <div className="rounded-xl border border-slate-300 p-4 text-sm dark:border-slate-600"><p>ترحيل العام الدراسي يبدأ في سبتمبر، مع الاحتفاظ بفصول السنوات السابقة.</p><button className="min-h-11 mt-2 rounded-xl border border-indigo-700 px-4 py-2 font-bold text-indigo-800 dark:border-indigo-400 dark:text-indigo-200" disabled={isPending} onClick={() => { dismiss(); setPromotionConfirmed(false); setShowPromotion(true); }}>معاينة ترحيل العام الحالي</button></div>}
      {/* ── Page Header ──────────────────────────── */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-card overflow-hidden">
        <div className="h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-sky-500" />
        <div className="p-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-cairo">
                هيئة خدام إعدادي
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-xs font-bold border border-indigo-200/60 dark:border-indigo-800/40">
                {servants.length} خادم
              </span>
            </div>
            <p className="text-xs text-slate-600 font-tajawal mt-0.5">
              دليل فريق الخدمة والأدوار والمخدومين المسندين
            </p>
          </div>

          {isAdmin && (
            <button
              onClick={openAddModal}
              className="min-h-11 flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-bold transition-all shadow-sm shadow-indigo-600/25 active:scale-95 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>إضافة خادم</span>
            </button>
          )}
        </div>
      </div>
      <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm leading-relaxed text-sky-950 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100"><p className="font-bold">إضافة خادم تنشئ سجلاً في الدليل</p><p>الدخول للتطبيق يحتاج حساباً منفصلاً مرتبطاً بهذا السجل. إنشاء حساب الدخول أو دعوته وربطه يتم بواسطة مسؤول المشروع في Supabase. دور السجل يُطبق عند ربطه بحساب.</p></div>

      {/* Non-admin notice */}
      {!isAdmin && (
        <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/40 flex items-start gap-2.5 text-sm text-amber-800 dark:text-amber-200 font-tajawal">
          <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <span>
            أنت مسجل بحساب خادم. تعديل دليل الفريق والأدوار متاح لأمين الخدمة فقط.
          </span>
        </div>
      )}

      {/* ── Servants Grid ─────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {servants.map((servant) => {
          const isCurrentUser = servant.id === currentServant?.id;
          const assignedCount = youth.filter((y) => y.assigned_servant_id === servant.id && (!y.left_on || y.left_on > today)).length;
          const isAdminRole = servant.role === 'admin';

          return (
            <div
              key={servant.id}
              className={`relative rounded-3xl border transition-all duration-200 overflow-hidden ${isCurrentUser
                  ? 'bg-sky-50 dark:bg-sky-950/20 border-sky-200 dark:border-sky-800/60 shadow-card'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-xs hover:shadow-card hover:-translate-y-0.5'
                }`}
            >
              {/* Role stripe */}
              <div className={`absolute top-0 left-0 right-0 h-0.5 ${isAdminRole ? 'bg-gradient-to-r from-amber-400 to-orange-500' : 'bg-gradient-to-r from-sky-400 to-indigo-400'
                }`} />

              <div className="p-4">
                {/* Top row: avatar + name + actions */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    {/* Avatar */}
                    <div className={`w-11 h-11 rounded-2xl flex items-center justify-center text-base shrink-0 ${isAdminRole
                        ? 'bg-amber-50 dark:bg-amber-950/50 border border-amber-200/60 dark:border-amber-800/40 text-amber-600'
                        : 'bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sky-600 dark:text-sky-400'
                      }`}>
                      {isAdminRole ? '👑' : <CrossIcon className="w-5 h-5" />}
                    </div>

                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-cairo">
                          {servant.name}
                        </h4>
                        {isCurrentUser && (
                          <span className="text-xs px-1.5 py-0.5 rounded-full bg-sky-600 text-white font-bold">
                            أنت
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className={`text-xs px-2 py-0.5 rounded-md font-bold ${isAdminRole
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200/50 dark:border-amber-800/40'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                          }`}>
                          {isAdminRole ? 'أمين الخدمة' : 'خادم'}
                        </span>
                        <span className="text-xs text-slate-600 font-mono" dir="ltr">
                          {servant.phone || 'رقم الهاتف غير متوفر'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Admin edit/delete actions */}
                  {isAdmin && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openEditModal(servant)}
                        className="min-h-11 min-w-11 flex items-center justify-center p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 hover:text-sky-500 transition-colors"
                        title="تعديل"
                        aria-label={`تعديل بيانات ${servant.name}`}
                      >
                        <Edit2 className="min-h-11 w-3.5 h-3.5" />
                      </button>
                      <button
                        disabled={isPending} onClick={() => { dismiss(); setDeleteId(servant.id); }}
                        className="min-h-11 min-w-11 flex items-center justify-center p-1.5 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/40 text-slate-600 hover:text-rose-500 transition-colors"
                        title="مراجعة إمكانية حذف السجل"
                        aria-label={`مراجعة حذف سجل ${servant.name}`}
                      >
                        <Trash2 className="min-h-11 w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Assigned count */}
                <div className="mt-3 flex items-center justify-between px-3 py-2 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400 font-tajawal">
                    <Users className="w-3.5 h-3.5 text-sky-500" />
                    <span>المخدومون المسندون</span>
                  </div>
                  <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100 font-cairo">
                    {assignedCount}
                  </span>
                </div>

                {/* Footer actions */}
                <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <span className={`text-sm font-bold ${servant.auth_user_id ? 'text-emerald-800 dark:text-emerald-300' : 'text-amber-800 dark:text-amber-300'}`}>{servant.auth_user_id ? (isCurrentUser ? 'حساب مرتبط — أنت' : 'حساب دخول مرتبط') : 'غير مرتبط بحساب دخول'}</span>

                  {isValidEgyptianMobile(servant.phone) && <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:+${normalizeEgyptianMobile(servant.phone)}`}
                      className="min-h-11 min-w-11 flex items-center justify-center p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                      title="اتصال"
                      aria-label={`اتصال بالخادم ${servant.name}`}
                    >
                      <Phone className="min-h-11 w-3.5 h-3.5" />
                    </a>
                    <a
                      href={getWhatsAppLink(servant.phone, servant.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-11 flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold transition-colors shadow-sm shadow-emerald-600/20"
                    >
                      <MessageCircle className="w-3.5 h-3.5 fill-white stroke-none" />
                      <span>واتساب</span>
                    </a>
                  </div>}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Add/Edit Modal ────────────────────────── */}
      {isModalOpen && (
        <Portal onClose={closeForm}>
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col my-auto max-h-[calc(100dvh-2rem)] overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-indigo-500 to-sky-500 shrink-0" />

              <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-cairo">
                  {editingServant ? 'تعديل بيانات الخادم' : 'إضافة خادم جديد'}
                </h3>
                <button
                  type="button"
                  onClick={closeForm} disabled={isPending} aria-label="إغلاق نموذج الخادم"
                  className="min-h-11 w-11 h-11 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                >
                  ✕
                </button>
              </div>

              <form noValidate onSubmit={handleSubmit} onChange={() => setDirty(true)} className="flex flex-col flex-1 overflow-hidden">
                <div className="p-5 overflow-y-auto space-y-4">
                  <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-950 dark:bg-sky-950 dark:text-sky-100">{editingServant ? 'تعديلات هذا النموذج تخص سجل الدليل ودوره. بيانات تسجيل الدخول تُدار بشكل منفصل.' : 'ستتم إضافة الخادم للدليل فقط. يحتاج حساب دخول وربطه بالسجل ليستخدم التطبيق.'}</p>
                  {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
                  <div>
                    <label htmlFor="servant-name" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      الاسم الكامل *
                    </label>
                    <input
                      id="servant-name" disabled={isPending} autoComplete="name" aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name ? 'servant-name-error' : undefined}
                      type="text"
                      required
                      placeholder="مثال: م/ مارك عادل"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500 placeholder:text-slate-400"
                    />
                    {fieldErrors.name && <p id="servant-name-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.name}</p>}
                  </div>

                  <div>
                    <label htmlFor="servant-phone" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      رقم الموبايل (اختياري)
                    </label>
                    <input
                      type="tel"
                      id="servant-phone" disabled={isPending} autoComplete="tel" aria-invalid={!!fieldErrors.phone} aria-describedby="servant-phone-help servant-phone-error"
                      dir="ltr"
                      placeholder="012XXXXXXXX"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm text-right font-mono focus:outline-none focus:ring-2 focus:ring-sky-500 placeholder:text-slate-400"
                    />
                    <p id="servant-phone-help" className="mt-1 text-sm text-slate-600 dark:text-slate-300">اتركه فارغاً إذا كان غير متوفر.</p>
                    {fieldErrors.phone && <p id="servant-phone-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.phone}</p>}
                  </div>

                  <div>
                    <label htmlFor="servant-role" className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                      الدور والصلاحية
                    </label>
                    <select
                      id="servant-role" disabled={isPending} aria-invalid={!!fieldErrors.role} aria-describedby={fieldErrors.role ? 'servant-role-error' : undefined}
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value as ServantRole })}
                      className="min-h-11 w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    >
                      <option value="servant">خادم — تسجيل حضور وافتقاد</option>
                      <option value="admin">أمين خدمة — إدارة كاملة</option>
                    </select>
                    {fieldErrors.role && <p id="servant-role-error" role="alert" className="mt-1 text-sm text-red-700 dark:text-red-300">{fieldErrors.role}</p>}
                  </div>
                </div>

                {confirmDiscard && <div role="alert" className="mx-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p>لديك تعديلات لم تُحفظ. هل تريد تجاهلها؟</p><div className="mt-2 flex gap-2"><button type="button" className="min-h-11 rounded-xl border border-amber-700 px-3 font-bold" onClick={() => setConfirmDiscard(false)}>متابعة التعديل</button><button type="button" className="min-h-11 rounded-xl bg-red-700 px-3 font-bold text-white" onClick={() => setIsModalOpen(false)}>تجاهل وإغلاق</button></div></div>}
                <div className="min-h-11 flex items-center justify-end gap-2 p-4 pt-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 shrink-0">
                  <button
                    type="button"
                    onClick={closeForm} disabled={isPending}
                    className="min-h-11 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                  >
                    إلغاء
                  </button>
                  <button
                    type="submit" disabled={isPending}
                    className="min-h-11 px-5 py-2.5 rounded-2xl bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-bold transition-all shadow-sm shadow-indigo-600/25 active:scale-95"
                  >
                    {isPending ? 'جارٍ الحفظ…' : editingServant ? 'حفظ التعديلات' : 'إضافة سجل الخادم'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </Portal>
      )}

      {/* ── Delete Confirm Modal ──────────────────── */}
      {deleteId && (
        <Portal onClose={() => { if (!isPending) setDeleteId(null); }}>
          <div className="min-h-11 fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
            <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-sm w-full p-6 border border-slate-200 dark:border-slate-800 shadow-2xl text-center space-y-3 my-auto max-h-[calc(100dvh-2rem)] overflow-y-auto">
              <div className="w-12 h-12 mx-auto rounded-full bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-2xl">
                🗑️
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-cairo">
                حذف سجل {servants.find(s => s.id === deleteId)?.name}؟
              </h4>
              <p className="text-sm text-slate-500 dark:text-slate-400 font-tajawal leading-relaxed">
                لديه {youth.filter(y => y.assigned_servant_id === deleteId && (!y.left_on || y.left_on > today)).length} مخدوم نشط مسند. أعد توزيعهم من دليل المخدومين باختيار اسمه في فلتر الخادم، ثم عدّل الخادم الراعي لكل مخدوم. إذا حذفت السجل قبل إعادة التوزيع فسيصبح الخادم الراعي لهم غير محدد.
              </p>
              <a href={`/?tab=youth&directoryServant=${encodeURIComponent(deleteId)}&directoryView=active`} className="min-h-11 inline-flex items-center rounded-xl border border-sky-700 px-4 py-2 text-sm font-bold text-sky-800 dark:border-sky-400 dark:text-sky-200">فتح المخدومين المسندين لإعادة التوزيع</a>
              {deletionBlockers && <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-right text-sm text-amber-950">{deletionBlockers.isCurrentUser && <p>لا يمكن حذف سجل حسابك الحالي.</p>}{deletionBlockers.lastAdmin && <p>هذا آخر أمين خدمة مرتبط بحساب؛ يجب توفير أمين خدمة آخر أولاً.</p>}{(deletionBlockers.followUps > 0 || deletionBlockers.tasks > 0) && <p>توجد سجلات مرتبطة محملة: {deletionBlockers.followUps} افتقاد و{deletionBlockers.tasks} مهمة. احتفظ بسجل الخادم وأعد توزيع مخدوميه للحفاظ على التاريخ.</p>}<p>يفحص الخادم أيضاً السجلات الأقدم عند الحذف، وقد يرفض الحذف للحفاظ عليها. حذف سجل الدليل لا يحذف حساب الدخول في Supabase.</p></div>}
              {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setDeleteId(null)} disabled={isPending}
                  className="min-h-11 px-4 py-2.5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-bold text-slate-600 dark:text-slate-400 hover:bg-slate-200 transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(deleteId)} disabled={cannotDelete || isPending}
                  className="min-h-11 px-4 py-2.5 rounded-2xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-bold transition-all shadow-sm shadow-rose-600/25 active:scale-95"
                >
                  {isPending ? 'جارٍ الحذف…' : 'حذف سجل الدليل'}
                </button>
              </div>
            </div>
          </div>
        </Portal>
      )}
      {showPromotion && <Portal onClose={() => { if (!isPending) setShowPromotion(false); }}><div className="min-h-11 fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-4 backdrop-blur-sm"><div className="my-auto max-h-[calc(100dvh-2rem)] w-full max-w-lg space-y-4 overflow-y-auto rounded-3xl bg-white p-5 dark:bg-slate-900"><h3 className="font-cairo text-base font-bold">معاينة ترحيل العام الدراسي</h3><p className="text-sm text-slate-700 dark:text-slate-200">العام الذي يبدأ في <b dir="ltr">{yearStart}</b>. المعاينة تشمل المستمرين قبل هذا التاريخ الذين لم يسجل لهم فصل في العام الحالي. العملية لا تتكرر في العام نفسه.</p>{(['1st Prep', '2nd Prep', '3rd Prep'] as const).map(year => { const items = promotionPreview.filter(y => y.school_year === year); return <div key={year} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700"><h4 className="font-bold">{year === '1st Prep' ? 'أولى ← ثانية' : year === '2nd Prep' ? 'ثانية ← ثالثة' : 'ثالثة ← الأرشيف'}: {items.length}</h4><p className="mt-1 text-sm">{items.length ? items.map(y => y.name).join('، ') : 'لا توجد أسماء'}</p></div>; })}<p className="text-sm text-slate-600 dark:text-slate-300">الإجمالي المتوقع: {promotionPreview.length}. تُحفظ السجلات السابقة. يعيد الخادم التحقق وقت التنفيذ؛ إذا نُفذ الترحيل لهذا العام مسبقاً فلن يغير أي سجل.</p>{promotionPreview.length > 0 && <label className="flex min-h-11 items-center gap-3 rounded-xl border border-amber-300 p-3 text-sm"><input type="checkbox" checked={promotionConfirmed} disabled={isPending} onChange={e => setPromotionConfirmed(e.target.checked)} className="h-5 w-5" />راجعت الأسماء وأوافق على الترحيل والأرشفة الموضحين.</label>}{error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}<div className="flex justify-end gap-2"><button disabled={isPending} onClick={() => setShowPromotion(false)} className="min-h-11 rounded-xl border px-4 py-2 text-sm font-bold">إلغاء</button><button disabled={isPending || !promotionConfirmed || promotionPreview.length === 0} onClick={() => void run(async () => { await promoteAcademicYear(); setShowPromotion(false); })} className="min-h-11 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-800 disabled:opacity-50">{isPending ? 'جارٍ الترحيل…' : 'تنفيذ الترحيل'}</button></div></div></div></Portal>}
    </div>
  );
}
