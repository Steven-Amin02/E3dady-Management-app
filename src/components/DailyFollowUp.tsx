"use client";

import { useApp } from "@/context/AppContext";
import { formatDateArabic, schoolYearLabel, getTimeBasedGreeting } from "@/lib/utils";
import { eligibleYouth } from "@/lib/attendanceModel";
import { DailySingleFollowUpCard, YouthFollowUpActions } from "@/components/DailySingleFollowUpCard";
import { MemberSparkline } from "@/components/MemberSparkline";
import { ChevronLeft, Users } from "lucide-react";

interface DailyFollowUpProps {
  onOpenNotifications: () => void;
  onNavigateAttendance: () => void;
  onNavigateYouth?: (youthId: string) => void;
}

export function DailyFollowUp({ onNavigateAttendance, onNavigateYouth }: DailyFollowUpProps) {
  const { currentServant, lastFridayDate, dailyFollowUpYouth, getAbsentAssignedYouth, allYouth, today, attendance } = useApp(state => ({
    currentServant: state.currentServant, lastFridayDate: state.lastFridayDate,
    dailyFollowUpYouth: state.dailyFollowUpYouth, getAbsentAssignedYouth: state.getAbsentAssignedYouth,
    allYouth: state.youth, today: state.today, attendance: state.attendance,
  }));
  const youth = eligibleYouth(allYouth, today);
  const assignedYouth = youth.filter(member => member.assigned_servant_id === currentServant?.id);
  const absentAssignedYouth = getAbsentAssignedYouth(currentServant?.id);
  const otherAssignedYouth = assignedYouth.filter(member => member.id !== dailyFollowUpYouth?.youth.id);

  return (
    <div className="space-y-4 pb-4 animate-fade-in">
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <p className="text-sm font-bold text-sky-700 dark:text-sky-300">اليوم · {formatDateArabic(today)}</p>
        <h2 className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">{getTimeBasedGreeting()}، {currentServant?.name || "يا خادم المسيح"}</h2>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">ابدأ بالتواصل، ثم سجّل النتيجة لمشاركة المتابعة مع فريق الخدمة.</p>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          <span className="rounded-lg bg-slate-100 px-3 py-2 dark:bg-slate-800">مخدوموك: {assignedYouth.length}</span>
          <span className="rounded-lg bg-slate-100 px-3 py-2 dark:bg-slate-800">غائبون في آخر لقاء: {absentAssignedYouth.length}</span>
        </div>
        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">آخر لقاء تتابعه الخدمة: {formatDateArabic(lastFridayDate)}</p>
      </section>

      <DailySingleFollowUpCard key={(dailyFollowUpYouth?.youth.id ?? "none") + today} candidate={dailyFollowUpYouth} onOpenSharedAttendance={onNavigateAttendance} onNavigateYouth={onNavigateYouth} />

      <button type="button" onClick={onNavigateAttendance} className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-right dark:border-slate-700 dark:bg-slate-900">
        <span className="flex items-center gap-3"><Users className="h-6 w-6 shrink-0 text-sky-700 dark:text-sky-300" /><span><span className="block text-sm font-bold text-slate-900 dark:text-slate-100">كشف الحضور العام</span><span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">تسجيل ومتابعة اللقاء المشترك · {youth.length} مخدوم</span></span></span><ChevronLeft className="h-5 w-5 shrink-0 text-slate-500" />
      </button>

      {otherAssignedYouth.length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <summary className="min-h-11 cursor-pointer text-base font-bold text-slate-900 dark:text-slate-100">باقي مخدوميك · {otherAssignedYouth.length}</summary>
          <p className="mb-3 text-sm text-slate-600 dark:text-slate-300">اختر مخدوماً للتواصل وتسجيل نتيجة المتابعة.</p>
          <div className="space-y-3">
            {otherAssignedYouth.map(member => (
              <details key={member.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/40">
                <summary className="min-h-11 cursor-pointer text-base font-bold text-slate-900 dark:text-slate-100">{member.name}<span className="mr-2 text-sm font-normal text-slate-600 dark:text-slate-300">{schoolYearLabel(member.school_year)}</span></summary>
                <div className="mt-3 space-y-3">
                  <MemberSparkline youthId={member.id} attendance={attendance} windowSize={8} referenceDateStr={lastFridayDate} compact showStreakBadge={false} />
                  <YouthFollowUpActions youth={member} lastFridayDate={lastFridayDate} onNavigateYouth={onNavigateYouth} compact />
                </div>
              </details>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
