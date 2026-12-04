'use client';

import { useState, type FormEvent } from 'react';
import { AUDIT_REASON_OPTIONS, AuditReasonCategory } from '@/lib/fridayCalendar';
import { formatDateArabic } from '@/lib/utils';
import { ShieldAlert, Check, X, FileText } from 'lucide-react';
import { Portal } from '@/components/Portal';

interface AdminAuditReasonModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (reasonCategory: AuditReasonCategory, notes: string) => void;
  sessionDate: string;
  isSaving?: boolean;
}

export function AdminAuditReasonModal({
  isOpen,
  onClose,
  onConfirm,
  sessionDate,
  isSaving,
}: AdminAuditReasonModalProps) {
  const [selectedCategory, setSelectedCategory] = useState<AuditReasonCategory | ''>('');
  const [notes, setNotes] = useState<string>('');
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedCategory) { setError('اختر سبب التعديل قبل الحفظ.'); return; }
    if (notes.trim().length < 3) { setError('اكتب توضيحاً من ٣ أحرف على الأقل لتوثيق التعديل.'); return; }
    setError('');
    onConfirm(selectedCategory, notes.trim());
  };

  return (
    <Portal onClose={isSaving ? undefined : onClose}>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fade-in">
        <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col my-auto max-h-[calc(100dvh-2rem)] overflow-hidden">
          {/* Header */}
          <div className="flex items-start justify-between gap-3 p-5 pb-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 dark:text-slate-100 font-cairo">
                توثيق تعديل السجل التاريخي
              </h3>
              <p className="text-xs text-slate-500 font-tajawal">
                {formatDateArabic(sessionDate)} • متاح لكل خدام الخدمة
              </p>
            </div>
          </div>

          <button
            type="button"
            data-dialog-close
            aria-label="إغلاق توثيق التعديل"
            disabled={isSaving}
            onClick={onClose}
            className="grid size-11 shrink-0 place-items-center rounded-lg text-slate-600 hover:text-slate-800 dark:text-slate-300 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

          <form onSubmit={handleSubmit} className="flex flex-col flex-1 overflow-hidden">
            <div className="p-5 overflow-y-auto space-y-4">
              {/* Warning info */}
              <p className="text-xs text-slate-600 dark:text-slate-300 font-tajawal leading-relaxed bg-amber-50 dark:bg-amber-950/40 p-3 rounded-2xl border border-amber-200 dark:border-amber-900/60">
                تعديل سجل مؤرشف متاح لكل خدام الخدمة، لكنه يتطلب توثيق السبب وسيقيد باسمك في سجل التدقيق التاريخي.
              </p>

              {/* Reason categories */}
              <fieldset disabled={isSaving} className="space-y-2">
                <legend className="text-sm font-bold text-slate-700 dark:text-slate-300 font-cairo block">
                  سبب التعديل (مطلوب):
                </legend>
                <div className="space-y-1.5">
                  {AUDIT_REASON_OPTIONS.map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex min-h-11 items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer text-sm transition-all ${
                        selectedCategory === opt.id
                          ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-400 dark:border-sky-700 text-sky-900 dark:text-sky-200 font-bold shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                      }`}
                    >
                      <input
                        type="radio"
                        name="audit_reason"
                        required
                        checked={selectedCategory === opt.id}
                        onChange={() => setSelectedCategory(opt.id)}
                        className="accent-sky-600 w-4 h-4"
                      />
                      <span>{opt.icon}</span>
                      <span className="font-tajawal flex-1">{opt.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>

              {/* Notes textarea */}
              <div className="space-y-1.5">
                <label htmlFor="attendance-audit-notes" className="text-sm font-bold text-slate-700 dark:text-slate-300 font-cairo flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-slate-400" />
                  <span>توضيح التعديل (مطلوب):</span>
                </label>
                <textarea required minLength={3}
                  id="attendance-audit-notes"
                  aria-describedby="attendance-audit-help"
                  disabled={isSaving}
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ما الذي تغيّر، وكيف تحققت من صحة التعديل؟"
                  className="w-full bg-slate-50 dark:bg-slate-800 text-sm rounded-xl p-3 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-sky-500 font-tajawal resize-none"
                />
                <p id="attendance-audit-help" className="text-xs text-slate-600 dark:text-slate-300">٣ أحرف على الأقل. سيظهر السبب والتوضيح مع اسمك في سجل التدقيق.</p>
              </div>
              {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
            </div>

            {/* Action buttons */}
            <div className="flex items-center justify-end gap-2 p-4 pt-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 shrink-0">
              <button
                type="button"
                disabled={isSaving}
                onClick={onClose}
                className="min-h-11 px-4 py-2.5 rounded-xl text-sm font-bold font-cairo text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
              >
                إلغاء
              </button>

              <button
                type="submit"
                disabled={isSaving || !selectedCategory || notes.trim().length < 3}
                className="min-h-11 px-5 py-2.5 rounded-xl text-sm font-bold font-cairo text-white bg-sky-700 hover:bg-sky-800 shadow-md flex items-center gap-1.5 active:scale-95 transition-all disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{isSaving ? 'جارِ التوثيق والحفظ...' : 'تأكيد وحفظ السجل التاريخي'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
}
