'use client';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '@/context/AppContext';
import { attendanceKey, consecutiveAbsences, eligibleYouth, indexAttendance, schoolYearAt } from '@/lib/attendanceModel';
import { addDays, dayOfWeek, validDate } from '@/lib/serviceDate';
import { defaultAttendanceDate, isAttendanceDateLoaded } from '@/lib/attendanceUi';
import { useUrlState } from '@/lib/useUrlState';
import { normalizeArabic } from '@/lib/arabicUtils';
import { formatDateArabic, schoolYearLabel } from '@/lib/utils';
import { uiError as errorMessage } from '@/lib/uiErrors';
import { evaluateYouthPastoralRisk } from '@/lib/pastoralAnalytics';
import { getSessionLifecycleState, type AuditReasonCategory } from '@/lib/fridayCalendar';
import type { Attendance, AttendanceStatus, SchoolYear, Youth } from '@/types/database';
import { FridayCalendarRibbon } from '@/components/FridayCalendarRibbon';
import { AdminAuditReasonModal } from '@/components/AdminAuditReasonModal';
import { MemberSparkline } from '@/components/MemberSparkline';
import { Portal } from '@/components/Portal';

const statusOptions: { value: AttendanceStatus; label: string }[] = [
  { value: 'present', label: 'حاضر' }, { value: 'absent', label: 'غائب' }, { value: 'excused', label: 'معتذر' },
];
const AttendanceRow = memo(function AttendanceRow({ member, status, records, date, locked, conflict, onStatus, onHistory, onReloadConflict }: {
  member: Youth; status?: AttendanceStatus; records: Attendance[]; date: string; locked: boolean; conflict: boolean;
  onStatus: (id: string, status: AttendanceStatus | null) => void; onHistory: (member: Youth) => void;
  onReloadConflict: (id: string) => void;
}) {
  const risk = useMemo(() => evaluateYouthPastoralRisk(member, records, date), [member, records, date]);
  return <article className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 space-y-3">
    <div className="flex justify-between items-start gap-3">
      <div><h3 className="font-bold">{member.name}</h3><p className="text-xs text-slate-500">{schoolYearAt(member, date) ? schoolYearLabel(schoolYearAt(member, date)) : 'الفصل التاريخي غير موثق'} · {risk.meta.badgeText}</p></div>
      <div className="flex gap-1 text-sm underline">{member.phone.replace(/\D/g, '').length >= 7 && <a className="grid min-h-11 min-w-11 place-items-center px-2" aria-label={`اتصال بـ ${member.name}`} href={`tel:${member.phone.replace(/[^0-9+]/g, '')}`}>اتصال</a>}<button className="min-h-11 min-w-11 px-2" aria-label={`سجل حضور ${member.name}`} onClick={() => onHistory(member)}>السجل</button></div>
    </div>
    {conflict && <div role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200"><p>غيّر خادم آخر هذا السجل. حمّل آخر حالة لهذا المخدوم ثم راجع اختيارك؛ ستبقى تعديلات الآخرين في مسودتك.</p><button type="button" disabled={locked} onClick={() => onReloadConflict(member.id)} className="mt-1 min-h-11 underline disabled:opacity-50">تحميل آخر حالة لهذا المخدوم</button></div>}
    <MemberSparkline youthId={member.id} attendance={records} referenceDateStr={date} compact />
    <div className="grid grid-cols-4 gap-2">
      {statusOptions.map(option => <button key={option.value} disabled={locked} aria-pressed={status === option.value}
        aria-label={`${member.name}: ${option.label}`}
        className={`min-h-11 rounded-xl py-2 text-sm border disabled:opacity-50 ${status === option.value ? 'bg-sky-700 border-sky-700 text-white' : 'border-slate-300 dark:border-slate-600'}`}
        onClick={() => onStatus(member.id, option.value)}>{option.label}</button>)}
      <button disabled={locked || !status} aria-label={`${member.name}: إعادة لغير مسجل`} onClick={() => onStatus(member.id, null)} className="min-h-11 rounded-xl border border-slate-300 px-1 text-xs disabled:opacity-40 dark:border-slate-600">غير مسجل</button>
    </div>
  </article>;
});

export function SharedAttendanceTable({ initialDate, date: controlledDate, onDateChange }: { initialDate?: string; date?: string; onDateChange?: (date: string) => void }) {
  const { allYouth, servants, attendance, saveAttendance, editAttendance, discardDraft, discardDraftChanges, ensureSession, today, pendingOperations, attendanceRange, loadedSessionDates, attendanceDrafts } = useApp(s => ({
    allYouth: s.youth, servants: s.servants, attendance: s.attendance, saveAttendance: s.saveAttendance,
    editAttendance: s.editAttendance, discardDraft: s.discardDraft, ensureSession: s.ensureSession, today: s.today,
    discardDraftChanges: s.discardDraftChanges, pendingOperations: s.pendingOperations,
    attendanceRange: s.attendanceRange, loadedSessionDates: s.loadedSessionDates,
    attendanceDrafts: s.attendanceDrafts,
  }));
  const [localDate, setLocalDate] = useState(initialDate && validDate(initialDate) && dayOfWeek(initialDate) === 5 ? initialDate : defaultAttendanceDate(today));
  const date = controlledDate && validDate(controlledDate) && dayOfWeek(controlledDate) === 5 ? controlledDate : localDate;
  const latestSessionDate = defaultAttendanceDate(today);
  const [search, setSearch] = useUrlState('attendanceSearch', '');
  const [yearValue, setYear] = useUrlState('attendanceYear', 'all');
  const year: SchoolYear | 'all' = (['1st Prep', '2nd Prep', '3rd Prep'] as string[]).includes(yearValue) ? yearValue as SchoolYear : 'all';
  const [unrecordedValue, setUnrecordedValue] = useUrlState('attendanceUnrecorded', '');
  const unrecordedOnly = unrecordedValue === '1';
  const [saving, setSaving] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const [history, setHistory] = useState<Youth | null>(null), [loadingDate, setLoadingDate] = useState<string | null>(null);
  const draft = useApp(s => s.attendanceDrafts[date]);
  const youth = useMemo(() => eligibleYouth(allYouth, date), [allYouth, date]);
  const lifecycle = useMemo(() => getSessionLifecycleState(date, new Date(today + 'T12:00:00Z')), [date, today]);
  const historical = lifecycle.state === 'locked';
  const pending = pendingOperations.some(op => op.kind === 'attendance' && op.changes.some(c => c.session_date === date));
  const available = isAttendanceDateLoaded(date, attendanceRange, loadedSessionDates);
  const locked = saving || loadingDate === date || !available || pending || lifecycle.state === 'upcoming';
  const isUpcoming = lifecycle.state === 'upcoming';
  const index = useMemo(() => indexAttendance(attendance), [attendance]);
  const statuses = useMemo(() => {
    const map: Record<string, AttendanceStatus> = {};
    for (const member of youth) {
      const status = index.byKey.get(attendanceKey(member.id, date))?.status;
      if (status) map[member.id] = status;
    }
    for (const [id, change] of Object.entries(draft ?? {})) {
      if (change.status === null) delete map[id]; else map[id] = change.status;
    }
    return map;
  }, [youth, index, date, draft]);
  useEffect(() => {
    let active = true;
    // The asynchronous result changes feedback, never the user's draft.
    void ensureSession(date).catch(e => { if (active) setError(errorMessage(e)); })
      .finally(() => { if (active) setLoadingDate(null); });
    return () => { active = false; };
  }, [date, ensureSession]);
  const chooseDate = async (value: string) => {
    if (saving) return;
    if (!validDate(value) || dayOfWeek(value) !== 5) { setError('اختر تاريخ يوم جمعة صالح'); return; }
    setMessage(''); setError(''); setLoadingDate(value);
    if (value === date) {
      try { await ensureSession(value); } catch (e) { setError(errorMessage(e)); }
      finally { setLoadingDate(null); }
    } else {
      // The date effect owns loading a newly selected session; avoid duplicate network reads.
      setLocalDate(value); onDateChange?.(value);
    }
  };
  const changeStatus = useCallback((id: string, status: AttendanceStatus | null) => {
    if (!locked) void editAttendance(date, { [id]: status }).catch(e => setError(errorMessage(e)));
  }, [locked, editAttendance, date]);
  const showHistory = useCallback((member: Youth) => setHistory(member), []);
  const reloadConflict = useCallback((id: string) => {
    void discardDraftChanges(date, [id]).then(() => ensureSession(date)).catch(e => setError(errorMessage(e)));
  }, [date, discardDraftChanges, ensureSession]);
  const filtered = useMemo(() => {
    const query = normalizeArabic(search), number = search.replace(/\D/g, '');
    return youth.filter(y => (year === 'all' || schoolYearAt(y, date) === year) &&
      (!unrecordedOnly || !statuses[y.id]) && (!search.trim() ||
      normalizeArabic(y.name).includes(query) || (number.length >= 2 && y.phone.replace(/\D/g, '').includes(number))))
      .sort((a, b) => a.school_year.localeCompare(b.school_year) || a.name.localeCompare(b.name, 'ar'));
  }, [youth, year, search, date, unrecordedOnly, statuses]);
  const stats = useMemo(() => {
    const count = (status: AttendanceStatus) => youth.filter(y => statuses[y.id] === status).length;
    const present = count('present'), absent = count('absent'), excused = count('excused');
    const recorded = present + absent + excused;
    return { present, absent, excused, recorded, unrecorded: youth.length - recorded,
      percentage: youth.length ? Math.round(present / youth.length * 100) : 0,
      recordedPercentage: recorded ? Math.round(present / recorded * 100) : 0 };
  }, [youth, statuses]);
  const draftDates = Object.keys(attendanceDrafts).filter(d => d !== date && Object.keys(attendanceDrafts[d] ?? {}).length > 0);
  const draftCount = Object.keys(draft ?? {}).length;
  const cohorts = useMemo(() => (['1st Prep', '2nd Prep', '3rd Prep'] as SchoolYear[]).map(schoolYear => {
    const members = youth.filter(y => schoolYearAt(y, date) === schoolYear);
    const present = members.filter(y => statuses[y.id] === 'present').length;
    return { schoolYear, total: members.length, present, percentage: members.length ? Math.round(present / members.length * 100) : 0 };
  }), [youth, statuses, date]);
  const repeatedAbsences = useMemo(() => youth.filter(y => statuses[y.id] === 'absent').map(y => ({
    name: y.name, count: Math.min(12, 1 + consecutiveAbsences(y.id, attendance, addDays(date, -7))),
    servant: servants.find(s => s.id === y.assigned_servant_id)?.name ?? 'غير محدد',
  })).filter(y => y.count >= 2).sort((a, b) => b.count - a.count), [youth, statuses, attendance, date, servants]);
  const summary = `تقرير حضور ${formatDateArabic(date)}\nالحاضرون: ${stats.present} من ${youth.length} (${stats.percentage}٪)\nالغائبون: ${stats.absent}\nالمعتذرون: ${stats.excused}\nغير مسجل: ${stats.unrecorded}\n${cohorts.map(c => `${schoolYearLabel(c.schoolYear)}: ${c.present} من ${c.total} (${c.percentage}٪)`).join('\n')}${repeatedAbsences.length ? '\nغياب متكرر:\n' + repeatedAbsences.map(y => `${y.name}: ${y.count} أسابيع، الخادم: ${y.servant}`).join('\n') : ''}${Object.keys(draft ?? {}).length ? '\nيتضمن تعديلات المسودة غير المرسلة.' : ''}`;
  async function save(category?: AuditReasonCategory, notes = '') {
    setSaving(true); setError(''); setMessage('');
    try {
      const result = await saveAttendance(date, category, notes);
      setMessage(result.cloudSynced ? `تم تأكيد حفظ تغييرات ${formatDateArabic(date)} على الخادم.` : `حُفظت تغييرات ${formatDateArabic(date)} على الجهاز وتنتظر تأكيد المزامنة.`);
      setAuditOpen(false);
    } catch (e) { setError(errorMessage(e)); }
    finally { setSaving(false); }
  }
  const stageAll = (status: AttendanceStatus | null) => {
    if (locked) return;
    const action = status === 'present' ? `تسجيل ${filtered.length} شابًا من المعروضين كحاضر` : 'إعادة حالات المعروضين إلى غير مسجل';
    if (window.confirm(`${action} في جلسة ${formatDateArabic(date)}؟`)) {
      void editAttendance(date, Object.fromEntries(filtered.map(y => [y.id, status]))).catch(e => setError(errorMessage(e)));
    }
  };
  return <div className="space-y-4 pb-[calc(12rem+env(safe-area-inset-bottom))]">
    <section className="space-y-3 rounded-2xl border border-sky-200 bg-white p-4 dark:border-sky-800 dark:bg-slate-900">
      <div>
        <h2 className="text-lg font-black">تسجيل الحضور</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{historical ? 'سجل تاريخي · التعديل متاح لكل الخدام مع توثيق السبب عند الحفظ.' : lifecycle.label}</p>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 text-sm font-bold" htmlFor="attendance-session-date">الجمعة المحددة
          <input id="attendance-session-date" type="date" disabled={saving} value={date} onChange={e => void chooseDate(e.target.value)} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 px-3 dark:border-slate-600 dark:bg-slate-800 disabled:opacity-50" />
        </label>
        <button type="button" aria-pressed={date === latestSessionDate} onClick={() => void chooseDate(latestSessionDate)} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-bold dark:border-slate-600">{latestSessionDate === today ? 'هذه الجمعة' : 'آخر جلسة'}</button>
        <button type="button" aria-pressed={date === addDays(latestSessionDate, 7)} onClick={() => void chooseDate(addDays(latestSessionDate, 7))} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm dark:border-slate-600">الجمعة القادمة</button>
      </div>
      <p className="text-sm font-bold text-sky-800 dark:text-sky-200">{formatDateArabic(date)}</p>
      {isUpcoming ? <p className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950/40 dark:text-sky-100">لم تبدأ هذه الجلسة بعد. اختر «آخر جلسة» لتسجيل الحضور.</p> : <div className="grid grid-cols-3 gap-2 text-center text-sm">
        <p className="rounded-xl bg-slate-100 p-2 dark:bg-slate-800">سُجّل <strong>{stats.recorded}/{youth.length}</strong></p>
        <p className="rounded-xl bg-emerald-50 p-2 text-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-100">حاضر <strong>{stats.present}</strong></p>
        <p className="rounded-xl bg-amber-50 p-2 text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">غير مسجل <strong>{stats.unrecorded}</strong></p>
      </div>}
    </section>
    {error && <p role="alert" className="rounded-xl bg-red-100 p-3 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-200">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900 dark:bg-sky-950/50 dark:text-sky-100">{message}</p>}
    {!available && !error && <p role="status" className="text-sm text-slate-600 dark:text-slate-300">جارِ تحميل سجل هذه الجلسة قبل إتاحة التعديل…</p>}
    {pending && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">تغييرات هذه الجلسة تنتظر تأكيد المزامنة. سيُتاح التعديل بعد تأكيد الحفظ.</p>}
    {draftDates.length > 0 && <details className="rounded-xl bg-amber-50 px-3 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-100">
      <summary className="min-h-11 cursor-pointer py-3">مسودات أخرى على الجهاز ({draftDates.length})</summary>
      <div className="flex flex-wrap gap-2 pb-3">{draftDates.sort().map(draftDate => <button key={draftDate} type="button" onClick={() => void chooseDate(draftDate)} className="min-h-11 rounded-lg border border-amber-400 px-3 underline">{formatDateArabic(draftDate)}</button>)}</div>
    </details>}
    <section aria-label="قائمة تسجيل الحضور" className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <label htmlFor="attendance-search" className="text-sm font-bold">ابحث عن مخدوم
          <input id="attendance-search" type="search" placeholder="الاسم أو الهاتف" value={search} onChange={e => setSearch(e.target.value)} className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 font-normal dark:border-slate-600 dark:bg-slate-800" />
        </label>
        <label htmlFor="attendance-year" className="text-sm font-bold">الفصل
          <select id="attendance-year" value={year} onChange={e => setYear(e.target.value as SchoolYear | 'all')} className="mt-1 block min-h-11 rounded-xl border border-slate-300 px-2 font-normal dark:border-slate-600 dark:bg-slate-800">
            <option value="all">كل الفصول</option>{(['1st Prep', '2nd Prep', '3rd Prep'] as SchoolYear[]).map(y => <option key={y} value={y}>{schoolYearLabel(y)}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" aria-pressed={unrecordedOnly} onClick={() => setUnrecordedValue(unrecordedOnly ? '' : '1')} className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${unrecordedOnly ? 'border-sky-700 bg-sky-700 text-white' : 'border-slate-300 dark:border-slate-600'}`}>غير مسجل فقط ({stats.unrecorded})</button>
        <details className="relative text-sm">
          <summary className="min-h-11 cursor-pointer py-3 font-bold underline">تسجيل جماعي ({filtered.length})</summary>
          <div className="absolute left-0 top-full z-20 w-64 space-y-1 rounded-xl border border-slate-300 bg-white p-2 shadow-lg dark:border-slate-600 dark:bg-slate-900">
            <button disabled={locked || !filtered.length} className="min-h-11 w-full rounded-lg px-3 text-right underline disabled:opacity-40" onClick={() => stageAll('present')}>تسجيل المعروضين كحاضر</button>
            <button disabled={locked || !filtered.length} className="min-h-11 w-full rounded-lg px-3 text-right underline disabled:opacity-40" onClick={() => stageAll(null)}>إعادة المعروضين لغير مسجل</button>
          </div>
        </details>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-300">عرض {filtered.length} من {youth.length} · اختر حالة كل مخدوم ثم احفظ من الشريط أسفل الشاشة.</p>
      <div className="grid gap-3 lg:grid-cols-2">{filtered.map(member => <AttendanceRow key={member.id} member={member} status={statuses[member.id]} records={attendance} date={date} locked={locked}
        conflict={!!draft?.[member.id] && draft[member.id].expected_version !== (index.byKey.get(attendanceKey(member.id, date))?.version ?? null)} onStatus={changeStatus} onHistory={showHistory} onReloadConflict={reloadConflict} />)}</div>
      {!filtered.length && <div className="rounded-2xl border border-dashed border-slate-300 p-5 text-center dark:border-slate-600"><p className="text-sm text-slate-600 dark:text-slate-300">{youth.length ? 'لا توجد نتائج تطابق البحث والمرشحات.' : 'لا يوجد مخدومون مؤهلون لهذه الجلسة.'}</p>{youth.length > 0 && <button type="button" className="mt-2 min-h-11 rounded-xl px-4 text-sm font-bold text-sky-800 underline dark:text-sky-200" onClick={() => { setSearch(''); setYear('all'); setUnrecordedValue(''); }}>مسح البحث والمرشحات</button>}</div>}
    </section>
    <details className="rounded-2xl border border-slate-200 bg-white px-4 dark:border-slate-700 dark:bg-slate-900">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">التقويم الكامل واختيار جلسة أخرى</summary>
      <div className="pb-4"><FridayCalendarRibbon selectedDate={date} onSelectDate={value => void chooseDate(value)} attendance={attendance} youth={allYouth} attendanceRange={attendanceRange} loadedSessionDates={loadedSessionDates} /></div>
    </details>
    <details className="rounded-2xl border border-slate-200 bg-white px-4 dark:border-slate-700 dark:bg-slate-900">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">تقرير الجلسة والمشاركة وإدارة المسودة</summary>
      <div className="space-y-3 pb-4">
        <p className="text-sm">حاضر {stats.present} ({stats.percentage}٪) · غائب {stats.absent} · معتذر {stats.excused} · غير مسجل {stats.unrecorded}</p>
        <p className="text-xs text-slate-600 dark:text-slate-300">نسبة الحضور من كامل المخدومين المؤهلين للجلسة. يُعامل تاريخ الانضمام غير المعروف كعضوية قائمة. {draftCount > 0 && 'يتضمن التقرير مسودة لم تُرسل بعد.'}</p>
        <div className="grid grid-cols-3 gap-2 text-center text-sm">{cohorts.map(cohort => <p key={cohort.schoolYear} className="rounded-xl bg-slate-100 p-2 dark:bg-slate-800">{schoolYearLabel(cohort.schoolYear)}<br /><strong>{cohort.present}/{cohort.total} ({cohort.percentage}٪)</strong></p>)}</div>
        <div className="flex flex-wrap gap-3"><button className="min-h-11 text-sm underline" onClick={() => void navigator.clipboard.writeText(summary).then(() => setMessage('تم نسخ التقرير.')).catch(e => setError(errorMessage(e)))}>نسخ تقرير الجلسة</button><a className="inline-flex min-h-11 items-center text-sm underline" href={`https://wa.me/?text=${encodeURIComponent(summary)}`} target="_blank" rel="noopener noreferrer">مشاركة عبر واتساب</a></div>
        {draftCount > 0 && <div className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/50 dark:text-amber-100"><p>المسودة محفوظة على الجهاز وتبقى عند التنقل. لم تُرسل هذه التعديلات بعد.</p><button className="mt-1 min-h-11 underline" disabled={saving} onClick={() => { if (window.confirm('إلغاء جميع تعديلات مسودة هذه الجلسة وتحميل أحدث البيانات؟')) void discardDraft(date).then(() => ensureSession(date)).catch(e => setError(errorMessage(e))); }}>إلغاء مسودة الجلسة كاملة</button></div>}
      </div>
    </details>
    {(draftCount > 0 || pending) && <div className="pointer-events-none fixed inset-x-0 z-30" style={{ bottom: 'calc(5rem + env(safe-area-inset-bottom))' }}>
      <div className="mx-auto max-w-6xl px-3.5 sm:px-5">
        <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-white/95 p-3 text-sm text-slate-800 shadow-lg backdrop-blur dark:border-sky-800 dark:bg-slate-900/95 dark:text-slate-100">
          <div className="min-w-0"><strong>{draftCount ? `${draftCount} تعديلات لم تُرسل` : pending ? 'بانتظار تأكيد الحفظ' : 'لا توجد تعديلات جديدة'}</strong><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{formatDateArabic(date)}{draftCount > 0 ? ' · مسودة على الجهاز' : ''}</p></div>
          <button disabled={locked || !draftCount} onClick={() => historical ? setAuditOpen(true) : void save()} className="min-h-11 shrink-0 rounded-xl bg-sky-700 px-4 py-2.5 font-bold text-white disabled:opacity-40">{saving ? 'جارِ الحفظ…' : 'حفظ التغييرات'}</button>
        </div>
      </div>
    </div>
    }
    {auditOpen && <AdminAuditReasonModal key={date} isOpen onClose={() => setAuditOpen(false)} sessionDate={date} isSaving={saving} onConfirm={(category, notes) => void save(category, notes)} />}
    {history && <Portal onClose={() => setHistory(null)}><div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4" onClick={() => setHistory(null)}>
      <div className="max-h-[85dvh] w-full max-w-lg space-y-3 overflow-auto rounded-2xl bg-white p-5 dark:bg-slate-900" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3"><h2 className="font-bold">سجل {history.name}</h2><button data-dialog-close className="min-h-11 min-w-11 rounded-lg px-3 text-sm underline" aria-label="إغلاق سجل الطالب" onClick={() => setHistory(null)}>إغلاق</button></div>
        <p className="text-sm text-slate-600 dark:text-slate-300">السجلات المحملة على الجهاز فقط. الجلسة غير المسجلة لا تعني الغياب.</p>
        <MemberSparkline youthId={history.id} attendance={attendance} referenceDateStr={date} />
        {(index.byYouth.get(history.id) ?? []).filter(row => row.session_date <= date).map(row => <p key={row.id} className="border-t py-2 text-sm">{formatDateArabic(row.session_date)} · {statusOptions.find(s => s.value === row.status)?.label} · {servants.find(s => s.id === row.recorded_by)?.name ?? 'غير معروف'}{row.pending ? ' (بانتظار المزامنة)' : ''}</p>)}
        {!(index.byYouth.get(history.id) ?? []).some(row => row.session_date <= date) && <p className="text-sm">لا توجد سجلات حضور محملة لهذا المخدوم حتى هذا التاريخ.</p>}
      </div>
    </div></Portal>}
  </div>;
}
