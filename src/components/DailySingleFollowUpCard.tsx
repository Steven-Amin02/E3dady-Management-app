"use client";

import { useId, useState } from "react";
import { useApp } from "@/context/AppContext";
import { formatDateArabic, schoolYearLabel } from "@/lib/utils";
import { serviceDate } from "@/lib/serviceDate";
import { followUpMessage, normalizeEgyptianMobile, type ContactAudience } from "@/lib/contactPresentation";
import type { DailyFollowUpCandidate } from "@/lib/followUpRotation";
import type { AttendanceStatus, PastoralOutcomeCategory, Youth } from "@/types/database";
import { MemberSparkline } from "@/components/MemberSparkline";
import { PastoralOutcomeModal } from "@/components/PastoralOutcomeModal";
import { PASTORAL_TRIAGE_CONFIG, PASTORAL_OUTCOME_OPTIONS } from "@/lib/pastoralAnalytics";
import { Phone, MessageCircle, CheckCircle2, Sparkles, UserCheck, FileCheck2, HeartHandshake } from "lucide-react";

interface YouthFollowUpActionsProps {
  youth: Youth;
  lastFridayDate?: string;
  lastFridayStatus?: AttendanceStatus | "unrecorded";
  alreadyContactedToday?: boolean;
  onNavigateYouth?: (youthId: string) => void;
  compact?: boolean;
}

/** Keep contact and result logging consistent from every member entry point. */
export function YouthFollowUpActions({ youth, lastFridayDate, lastFridayStatus, alreadyContactedToday = false, onNavigateYouth, compact = false }: YouthFollowUpActionsProps) {
  const { attendance, today, referenceFriday, pendingOperations, markYouthContacted, getYouthWithDetails, currentServant, isAdmin } = useApp(state => ({
    attendance: state.attendance, today: state.today, referenceFriday: state.lastFridayDate,
    pendingOperations: state.pendingOperations, markYouthContacted: state.markYouthContacted,
    getYouthWithDetails: state.getYouthWithDetails, currentServant: state.currentServant, isAdmin: state.isAdmin,
  }));
  const id = useId();
  const [selectedMethod, setSelectedMethod] = useState<"call" | "whatsapp">("call");
  const [isOutcomeOpen, setIsOutcomeOpen] = useState(false);
  const [audience, setAudience] = useState<ContactAudience>("youth");
  const [editedMessage, setEditedMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastSave, setLastSave] = useState<{ cloudSynced: boolean; outcome: PastoralOutcomeCategory; date: string } | null>(null);
  const date = lastFridayDate ?? referenceFriday;
  const status = lastFridayStatus ?? attendance.find(row => row.youth_id === youth.id && row.session_date === date)?.status ?? "unrecorded";
  const phone = normalizeEgyptianMobile(youth.phone);
  const message = editedMessage ?? followUpMessage({ name: youth.name, lastFridayDate: date, lastFridayStatus: status, audience });
  const pending = pendingOperations.find(operation => operation.kind === "contact" && operation.youthId === youth.id);
  const contactedToday = alreadyContactedToday || Boolean(youth.last_contacted_at && serviceDate(new Date(youth.last_contacted_at)) === today);
  const canLog = isAdmin || Boolean(currentServant && youth.assigned_servant_id === currentServant.id);
  const outcome = pending?.kind === "contact" ? pending.outcome : lastSave?.outcome ?? getYouthWithDetails(youth).last_follow_up_outcome;
  const outcomeInfo = PASTORAL_OUTCOME_OPTIONS.find(option => option.id === outcome);

  const handleConfirm = async (category: PastoralOutcomeCategory, method: "call" | "whatsapp", notes: string) => {
    setIsSaving(true);
    try {
      const result = await markYouthContacted(youth.id, method, notes, category);
      setLastSave({ cloudSynced: result.cloudSynced, outcome: category, date: today });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-3">
      {(pending || contactedToday || (lastSave?.cloudSynced && lastSave.date === today)) && (
        <div role="status" className={`rounded-xl border p-3 text-sm ${pending ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200" : "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"}`}>
          <p className="flex items-center gap-2 font-bold"><CheckCircle2 className="h-4 w-4 shrink-0" />{pending?.blocked ? "تعذر الحفظ السحابي؛ راجع المزامنة لمعالجة المحاولة." : pending ? "النتيجة محفوظة على هذا الجهاز وتنتظر المزامنة." : "تم حفظ نتيجة التواصل سحابياً اليوم."}</p>
          {outcomeInfo && <p className="mt-1">النتيجة: {outcomeInfo.label}</p>}
        </div>
      )}
      {!phone && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-bold">{youth.phone.trim() ? "رقم الهاتف غير صحيح" : "رقم الهاتف غير متوفر"}</p>
          <p className="mt-1">أضف رقم موبايل مصرياً صحيحاً لتفعيل الاتصال وواتساب.</p>
          {onNavigateYouth ? <button type="button" className="mt-2 min-h-11 rounded-lg border border-amber-400 px-3 font-bold" onClick={() => onNavigateYouth(youth.id)}>تحديث بيانات التواصل</button> : <p className="mt-1">يمكن تحديث الرقم من دليل المخدومين أو طلبه من مسؤول الخدمة.</p>}
        </div>
      )}
      {phone && (
        <details className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-700">
          <summary className="min-h-8 cursor-pointer font-bold text-slate-700 dark:text-slate-200">معاينة وتعديل رسالة واتساب</summary>
          <div className="mt-3 space-y-3">
            <fieldset>
              <legend className="mb-2 font-bold">صياغة الرسالة موجهة إلى</legend>
              <div className="flex flex-wrap gap-2">
                {([['youth', 'المخدوم'], ['guardian', 'ولي الأمر']] as const).map(([value, label]) => (
                  <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 dark:border-slate-700">
                    <input type="radio" name={`${id}-audience`} value={value} checked={audience === value} onChange={() => { setAudience(value); setEditedMessage(null); }} />{label}
                  </label>
                ))}
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">الاختيار يغيّر صياغة الرسالة فقط. ستُرسل إلى الرقم المسجل نفسه؛ تأكد من صاحبه قبل الإرسال.</p>
            </fieldset>
            <label htmlFor={`${id}-message`} className="block font-bold">نص الرسالة</label>
            <textarea id={`${id}-message`} rows={5} value={message} onChange={event => setEditedMessage(event.target.value)} className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm leading-relaxed text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100" />
            <p dir="ltr" className="font-mono text-sm text-slate-600 dark:text-slate-300">+{phone}</p>
          </div>
        </details>
      )}
      <div className="grid grid-cols-2 gap-2">
        {phone ? <>
          <a href={`https://wa.me/${phone}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" onClick={() => setSelectedMethod("whatsapp")} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 py-3 text-sm font-bold text-white hover:bg-emerald-800"><MessageCircle className="h-4 w-4" />واتساب</a>
          <a href={`tel:+${phone}`} onClick={() => setSelectedMethod("call")} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-sky-700 px-3 py-3 text-sm font-bold text-white hover:bg-sky-800"><Phone className="h-4 w-4" />اتصال</a>
        </> : <>
          <button type="button" disabled className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-slate-100 px-3 py-3 text-sm font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400"><MessageCircle className="h-4 w-4" />واتساب</button>
          <button type="button" disabled className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-slate-100 px-3 py-3 text-sm font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400"><Phone className="h-4 w-4" />اتصال</button>
        </>}
      </div>
      {canLog ? <button type="button" disabled={isSaving || Boolean(pending)} onClick={() => setIsOutcomeOpen(true)} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-sky-300 bg-sky-50 px-3 py-3 text-sm font-bold text-sky-800 disabled:opacity-60 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200"><FileCheck2 className="h-4 w-4" />{isSaving ? "جارٍ تسجيل النتيجة..." : pending ? "نتيجة التواصل تنتظر المزامنة" : "سجّل نتيجة التواصل بعد العودة"}</button> : <p className="text-sm text-slate-600 dark:text-slate-300">تسجيل النتيجة متاح للخادم المسؤول عن المخدوم ومسؤول الخدمة.</p>}
      {!compact && <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">فتح الاتصال أو واتساب لا يسجل نتيجة تلقائياً. دوّن ما حدث بعد التواصل، حتى لو لم يتم الرد.</p>}
      {isOutcomeOpen && <PastoralOutcomeModal key={youth.id + selectedMethod} isOpen onClose={() => setIsOutcomeOpen(false)} youth={youth} initialMethod={selectedMethod} onConfirm={handleConfirm} />}
    </div>
  );
}

interface DailySingleFollowUpCardProps {
  candidate: DailyFollowUpCandidate | null;
  onOpenSharedAttendance?: () => void;
  onNavigateYouth?: (youthId: string) => void;
}

export function DailySingleFollowUpCard({ candidate, onNavigateYouth }: DailySingleFollowUpCardProps) {
  const attendance = useApp(state => state.attendance);
  if (!candidate) return <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900"><UserCheck className="mx-auto h-8 w-8 text-sky-600" /><h3 className="text-lg font-bold">لا يوجد شباب مسندون لك حالياً</h3><p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">اطلب من مسؤول الخدمة تعيين مخدومين لك من دليل المخدومين أو الخدام.</p></div>;
  const { youth, lastFridayDate, lastFridayStatus, alreadyContactedToday, selectionReason, triageCategory } = candidate;
  const triage = PASTORAL_TRIAGE_CONFIG[triageCategory] || PASTORAL_TRIAGE_CONFIG.regular_active;
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="h-1.5 bg-sky-600" />
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-sky-700 dark:text-sky-300"><Sparkles className="h-4 w-4" />شاب اليوم للافتقاد</p><h2 className="text-2xl font-black text-slate-900 dark:text-slate-100">{youth.name}</h2></div>
          <span className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold dark:bg-slate-800">{schoolYearLabel(youth.school_year)}</span>
        </div>
        <YouthFollowUpActions key={youth.id} youth={youth} lastFridayDate={lastFridayDate} lastFridayStatus={lastFridayStatus} alreadyContactedToday={alreadyContactedToday} onNavigateYouth={onNavigateYouth} />
        <details className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
          <summary className="min-h-8 cursor-pointer text-sm font-bold text-slate-700 dark:text-slate-200">الحضور وسبب اختيار المخدوم</summary>
          <div className="mt-3 space-y-3 text-sm leading-relaxed">
            <p className="text-slate-600 dark:text-slate-300">آخر لقاء: {formatDateArabic(lastFridayDate)}</p>
            <MemberSparkline youthId={youth.id} attendance={attendance} windowSize={12} referenceDateStr={lastFridayDate} showConsistencyBadge showStreakBadge />
            <p><span className="font-bold">سبب الاختيار: </span>{selectionReason}</p>
            <p className="flex items-start gap-2 text-slate-600 dark:text-slate-300"><HeartHandshake className="mt-1 h-4 w-4 shrink-0" />{triage.actionRecommendation}</p>
            <p className="text-slate-600 dark:text-slate-300">{youth.last_contacted_at ? `آخر افتقاد: ${formatDateArabic(serviceDate(new Date(youth.last_contacted_at)))}` : "لم يتم افتقاده من قبل"}</p>
          </div>
        </details>
      </div>
    </section>
  );
}
