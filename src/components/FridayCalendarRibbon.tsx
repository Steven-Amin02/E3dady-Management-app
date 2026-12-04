'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { Attendance, Youth } from '@/types/database';
import { eligibleYouth } from '@/lib/attendanceModel';
import { generateAcademicFridays, getFridayTurnoutStats, getSessionLifecycleState } from '@/lib/fridayCalendar';
import { isAttendanceDateLoaded } from '@/lib/attendanceUi';

interface FridayCalendarRibbonProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  attendance: Attendance[];
  youth: Youth[];
  attendanceRange: { from: string; to: string };
  loadedSessionDates: string[];
}

const terms = [
  { id: 'all', label: 'كل العام' },
  { id: 'fall', label: 'الخريف والدراسة' },
  { id: 'lent', label: 'نصف العام' },
  { id: 'summer', label: 'الصيف والنشاط' },
] as const;

export function FridayCalendarRibbon({ selectedDate, onSelectDate, attendance, youth, attendanceRange, loadedSessionDates }: FridayCalendarRibbonProps) {
  const today = useApp(s => s.today);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [selectedTerm, setSelectedTerm] = useState<(typeof terms)[number]['id']>('all');
  // Keep every Friday reachable. Filtering never truncates the calendar around a selection.
  const allFridays = useMemo(() => generateAcademicFridays(new Date(selectedDate + 'T12:00:00Z')), [selectedDate]);
  const visibleFridays = useMemo(() => selectedTerm === 'all' ? allFridays : allFridays.filter(f => f.term === selectedTerm), [allFridays, selectedTerm]);

  useEffect(() => {
    const active = scrollContainerRef.current?.querySelector<HTMLElement>(`[data-date="${selectedDate}"]`);
    active?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }, [selectedDate, selectedTerm]);

  const scroll = (amount: number) => scrollContainerRef.current?.scrollBy({ left: amount, behavior: 'smooth' });

  return <div className="space-y-3">
    <p className="text-sm text-slate-600 dark:text-slate-300">جميع جُمع العام الدراسي {allFridays[0]?.date.slice(0, 4)}–{allFridays.at(-1)?.date.slice(0, 4)}. مرّر لاختيار أي جلسة، أو استخدم حقل التاريخ أعلاه لعام آخر.</p>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 dark:bg-slate-800" aria-label="فترة التقويم">
        {terms.map(term => <button key={term.id} type="button" aria-pressed={selectedTerm === term.id} onClick={() => setSelectedTerm(term.id)}
          className={`min-h-11 shrink-0 rounded-lg px-3 text-sm font-bold ${selectedTerm === term.id ? 'bg-white text-sky-800 shadow-sm dark:bg-slate-700 dark:text-sky-200' : 'text-slate-700 dark:text-slate-300'}`}>{term.label}</button>)}
      </div>
      <div className="flex gap-1">
        <button type="button" aria-label="تمرير التقويم لليمين" onClick={() => scroll(260)} className="grid size-11 place-items-center rounded-xl border border-slate-300 dark:border-slate-600"><ChevronRight className="size-5" /></button>
        <button type="button" aria-label="تمرير التقويم لليسار" onClick={() => scroll(-260)} className="grid size-11 place-items-center rounded-xl border border-slate-300 dark:border-slate-600"><ChevronLeft className="size-5" /></button>
      </div>
    </div>
    <div ref={scrollContainerRef} className="flex gap-2 overflow-x-auto px-1 pb-3 pt-1" style={{ scrollSnapType: 'x mandatory' }} aria-label="جلسات الجمعة">
      {visibleFridays.map(session => {
        const loaded = isAttendanceDateLoaded(session.date, attendanceRange, loadedSessionDates);
        const total = eligibleYouth(youth, session.date).length;
        const stats = getFridayTurnoutStats(attendance, total, session.date);
        const lifecycle = getSessionLifecycleState(session.date, new Date(today + 'T12:00:00Z'));
        const selected = selectedDate === session.date;
        const status = lifecycle.state === 'upcoming' ? 'لم تبدأ' : !loaded ? 'افتح لتحميل السجل' : stats.completion === 'empty' ? 'غير مسجل' : `${stats.presentCount} حاضر من ${total}`;
        return <button key={session.date} data-date={session.date} type="button" aria-pressed={selected}
          aria-label={`${session.fullLabel}، ${lifecycle.label}، ${status}`} onClick={() => onSelectDate(session.date)}
          className={`flex min-h-28 w-32 shrink-0 flex-col justify-between rounded-2xl border p-3 text-right ${selected ? 'border-sky-600 bg-sky-50 ring-2 ring-sky-600 dark:bg-sky-950/40' : 'border-slate-300 bg-slate-50 dark:border-slate-600 dark:bg-slate-800'}`} style={{ scrollSnapAlign: 'center' }}>
          <span className="text-sm font-bold">{session.displayDay} {session.displayMonth}</span>
          <span className="text-xs text-slate-600 dark:text-slate-300">{lifecycle.state === 'locked' ? 'تعديل مع توثيق' : lifecycle.label}</span>
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{status}</span>
          {loaded && stats.isRecorded && lifecycle.state !== 'upcoming' && <span className="text-xs text-slate-600 dark:text-slate-300">{stats.completion === 'partial' ? `سُجل ${stats.recordedTotal} من ${total}` : `الحضور ${stats.percentage}٪`}</span>}
        </button>;
      })}
    </div>
  </div>;
}
