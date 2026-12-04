'use client';

import { useId, useState, type FormEvent } from 'react';
import { uiError as errorMessage } from '@/lib/uiErrors';
import type { PastoralOutcomeCategory, Youth } from '@/types/database';
import { PASTORAL_OUTCOME_OPTIONS } from '@/lib/pastoralAnalytics';
import { triggerHaptic } from '@/lib/utils';
import { X, Check, MessageSquare, Phone } from 'lucide-react';
import { Portal } from '@/components/Portal';
import { useUnsavedChanges } from '@/lib/useUnsavedChanges';

interface PastoralOutcomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  youth: Youth;
  initialMethod?: 'call' | 'whatsapp';
  onConfirm: (outcome: PastoralOutcomeCategory, method: 'call' | 'whatsapp', notes: string) => Promise<void>;
}

export function PastoralOutcomeModal({ isOpen, onClose, youth, initialMethod = 'call', onConfirm }: PastoralOutcomeModalProps) {
  const id = useId();
  const [selectedOutcome, setSelectedOutcome] = useState<PastoralOutcomeCategory | null>(null);
  const [method, setMethod] = useState<'call' | 'whatsapp'>(initialMethod);
  const [notes, setNotes] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirty = !!selectedOutcome || !!notes.trim() || method !== initialMethod;
  useUnsavedChanges(isOpen && (dirty || isSubmitting));
  if (!isOpen) return null;

  const close = () => { if (!isSubmitting) { if (dirty) setConfirmDiscard(true); else onClose(); } };
  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedOutcome || isSubmitting) return;
    setSaveError('');
    setIsSubmitting(true);
    try {
      await onConfirm(selectedOutcome, method, notes.trim());
      triggerHaptic('success');
      onClose();
    } catch (error) {
      setSaveError(errorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Portal onClose={close}>
      <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/60 p-3 backdrop-blur-sm sm:p-4" onClick={event => { if (event.target === event.currentTarget) close(); }}>
        <form onSubmit={handleSave} aria-busy={isSubmitting} className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 p-4 dark:border-slate-800">
            <div><h3 className="text-lg font-black text-slate-900 dark:text-slate-100">نتيجة التواصل مع {youth.name}</h3><p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">سجّل ما حدث فعلاً. النتيجة والملاحظات متاحة لفريق الخدمة.</p></div>
            <button type="button" data-dialog-close onClick={close} disabled={isSubmitting} aria-label="إغلاق تسجيل النتيجة" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200"><X className="h-5 w-5" /></button>
          </div>
          <div className="space-y-5 overflow-y-auto p-4">
            {confirmDiscard && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950"><p>لديك نتيجة أو ملاحظات لم تُحفظ. هل تريد تجاهلها؟</p><div className="mt-2 flex flex-wrap gap-2"><button type="button" className="btn-secondary" onClick={() => setConfirmDiscard(false)}>متابعة التعديل</button><button type="button" className="min-h-11 rounded-xl bg-red-800 px-3 text-white" onClick={onClose}>تجاهل وإغلاق</button></div></div>}
            {saveError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">{saveError}</p>}
            <fieldset disabled={isSubmitting}>
              <legend className="mb-2 text-sm font-bold text-slate-800 dark:text-slate-200">وسيلة التواصل</legend>
              <div className="grid grid-cols-2 gap-2">
                {([['call', 'مكالمة هاتفية', Phone], ['whatsapp', 'رسالة واتساب', MessageSquare]] as const).map(([value, label, Icon]) => (
                  <label key={value} className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border p-3 text-sm font-bold ${method === value ? 'border-sky-400 bg-sky-50 text-sky-800 dark:border-sky-600 dark:bg-sky-950/40 dark:text-sky-200' : 'border-slate-300 text-slate-700 dark:border-slate-700 dark:text-slate-300'}`}>
                    <input type="radio" name={`${id}-method`} value={value} checked={method === value} onChange={() => { triggerHaptic('light'); setMethod(value); }} />
                    <Icon className="h-4 w-4 shrink-0" /><span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset disabled={isSubmitting} aria-describedby={`${id}-outcome-help`}>
              <legend className="mb-1 text-sm font-bold text-slate-800 dark:text-slate-200">نتيجة التواصل (مطلوب)</legend>
              <p id={`${id}-outcome-help`} className="mb-3 text-sm text-slate-600 dark:text-slate-300">اختر نتيجة واحدة؛ لا يتم اختيار أي نتيجة تلقائياً.</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PASTORAL_OUTCOME_OPTIONS.map(option => (
                  <label key={option.id} className={`flex min-h-16 cursor-pointer items-start gap-2.5 rounded-xl border p-3 ${selectedOutcome === option.id ? 'border-sky-400 bg-sky-50 text-sky-900 dark:border-sky-600 dark:bg-sky-950/40 dark:text-sky-100' : 'border-slate-300 bg-slate-50 text-slate-800 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-200'}`}>
                    <input type="radio" required name={`${id}-outcome`} value={option.id} checked={selectedOutcome === option.id} onChange={() => { triggerHaptic('light'); setSelectedOutcome(option.id); setSaveError(''); }} className="mt-1 shrink-0" />
                    <span className="text-lg" aria-hidden="true">{option.icon}</span>
                    <span><span className="block text-sm font-bold">{option.label}</span><span className="mt-1 block text-sm leading-relaxed text-slate-600 dark:text-slate-300">{option.description}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label htmlFor={`${id}-notes`} className="mb-2 block text-sm font-bold text-slate-800 dark:text-slate-200">ملاحظات مشتركة مع فريق الخدمة (اختياري)</label>
              <textarea id={`${id}-notes`} rows={3} value={notes} disabled={isSubmitting} onChange={event => setNotes(event.target.value)} placeholder="مثال: تواصلت مع ولي الأمر ويحتاج متابعة الأسبوع القادم." className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 border-t border-slate-200 p-4 dark:border-slate-800">
            <button type="submit" disabled={isSubmitting || !selectedOutcome} className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-3 text-sm font-bold text-white hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"><Check className="h-4 w-4" />{isSubmitting ? 'جارٍ حفظ النتيجة...' : 'حفظ نتيجة التواصل'}</button>
            <button type="button" disabled={isSubmitting} onClick={close} className="min-h-12 rounded-xl bg-slate-100 px-4 py-3 text-sm font-bold text-slate-700 disabled:opacity-50 dark:bg-slate-800 dark:text-slate-200">إلغاء</button>
          </div>
        </form>
      </div>
    </Portal>
  );
}
