'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BarChart3, CalendarCheck, Cake, ClipboardCheck, Download, HeartHandshake, Info, Search, Users } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { useUrlState } from '@/lib/useUrlState';
import { normalizeArabic } from '@/lib/arabicUtils';
import { analyticsCsv, ANALYTICS_YEARS, buildDashboardAnalytics, type AnalyticsCounts, type AnalyticsPeriod, type YouthAnalytics } from '@/lib/dashboardAnalytics';
import { formatBirthDate } from '@/lib/birthdate';
import { formatShortDateArabic, schoolYearLabel } from '@/lib/utils';
import type { SchoolYear } from '@/types/database';
import { HistoryExportPanel } from '@/components/HistoryExportPanel';

const number = new Intl.NumberFormat('ar-EG');
const n = (value: number) => number.format(value);
const rate = (value: number | null) => value === null ? '—' : `${n(value)}٪`;
const panel = 'min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700 dark:bg-slate-900';
const muted = 'text-sm leading-6 text-slate-600 dark:text-slate-300';
const statuses = [
  { key: 'present', label: 'حاضر', color: 'bg-emerald-600', text: 'text-emerald-700 dark:text-emerald-300' },
  { key: 'absent', label: 'غائب', color: 'bg-rose-500', text: 'text-rose-700 dark:text-rose-300' },
  { key: 'excused', label: 'معتذر', color: 'bg-amber-400', text: 'text-amber-800 dark:text-amber-200' },
  { key: 'unrecorded', label: 'غير مسجل', color: 'bg-slate-300 dark:bg-slate-600', text: 'text-slate-600 dark:text-slate-300' },
] as const;

interface Props {
  onOpenYouth: (id: string) => void;
  onOpenAttendance: (date: string) => void;
  onOpenBirthdays: () => void;
  onOpenDirectory: () => void;
}

function Section({ id, title, description, children, action }: { id?: string; title: string; description?: string; children: ReactNode; action?: ReactNode }) {
  return <section id={id} className={`${panel} scroll-mt-24`}>
    <div className="mb-4 flex flex-col items-start justify-between gap-2 sm:flex-row">
      <div className="min-w-0"><h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>{description && <p className={`mt-1 ${muted}`}>{description}</p>}</div>
      {action && <div className="grid w-full sm:block sm:w-auto sm:shrink-0">{action}</div>}
    </div>
    {children}
  </section>;
}

function StatusBar({ counts }: { counts: AnalyticsCounts }) {
  return <div aria-hidden="true" className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
    {statuses.map(status => <span key={status.key} className={status.color} style={{ width: `${counts.eligible ? counts[status.key] / counts.eligible * 100 : 0}%` }} />)}
  </div>;
}

function Metric({ label, value, detail, icon, accent = false }: { label: string; value: string; detail: string; icon: ReactNode; accent?: boolean }) {
  return <div className={`${panel} !p-3 sm:!p-5 ${accent ? 'border-sky-300 bg-sky-50/70 dark:border-sky-700 dark:bg-sky-950/30' : ''}`}>
    <div className="flex items-start justify-between gap-1.5"><p className="min-w-0 text-xs font-bold leading-5 text-slate-700 dark:text-slate-200 sm:text-sm">{label}</p><span className="shrink-0 text-sky-700 dark:text-sky-300" aria-hidden="true">{icon}</span></div>
    <p className="my-2 break-words text-2xl font-bold tabular-nums tracking-tight text-slate-950 dark:text-white sm:text-3xl">{value}</p>
    <p className="text-xs leading-5 text-slate-600 dark:text-slate-300">{detail}</p>
  </div>;
}

function YouthLink({ row, detail, onOpenYouth }: { row: YouthAnalytics; detail: string; onOpenYouth: Props['onOpenYouth'] }) {
  return <button type="button" onClick={() => onOpenYouth(row.youth.id)} className="flex min-h-14 w-full items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 text-right hover:bg-sky-50 dark:border-slate-700 dark:hover:bg-slate-800">
    <span className="min-w-0"><span className="block break-words text-sm font-bold text-sky-800 dark:text-sky-200">{row.youth.name}</span><span className="mt-1 block text-xs leading-5 text-slate-600 dark:text-slate-300">{detail}</span></span>
    <span className="shrink-0 text-xs leading-5 text-slate-500 dark:text-slate-400">فتح الملف</span>
  </button>;
}

export function AnalyticsDashboard({ onOpenYouth, onOpenAttendance, onOpenBirthdays, onOpenDirectory }: Props) {
  const { youth, servants, attendance, today, attendanceRange, loadedSessionDates, pendingOperations, attendanceDrafts, status } = useApp(s => ({
    youth: s.youth, servants: s.servants, attendance: s.attendance, today: s.today, attendanceRange: s.attendanceRange,
    loadedSessionDates: s.loadedSessionDates, pendingOperations: s.pendingOperations, attendanceDrafts: s.attendanceDrafts, status: s.status,
  }));
  const [periodValue, setPeriod] = useUrlState('analyticsPeriod', '12');
  const [yearValue, setYear] = useUrlState('analyticsYear', 'all');
  const [servantValue, setServant] = useUrlState('analyticsServant', 'all');
  const [selectedDate, setDate] = useUrlState('analyticsSession', '');
  const [search, setSearch] = useUrlState('analyticsSearch', '');
  const [sortValue, setSort] = useUrlState('analyticsSort', 'attention');
  const [attentionValue, setAttention] = useUrlState('analyticsAttention', 'absence');
  const [visibleCount, setVisibleCount] = useState(20);
  const [message, setMessage] = useState('');
  const period: AnalyticsPeriod = periodValue === '4' || periodValue === 'year' ? periodValue : '12';
  const year = ANALYTICS_YEARS.includes(yearValue as SchoolYear) ? yearValue as SchoolYear : 'all';
  const servantId = servantValue === 'unassigned' || servants.some(servant => servant.id === servantValue) ? servantValue : 'all';
  const data = useMemo(() => buildDashboardAnalytics({ youth, servants, attendance, today, attendanceRange, loadedSessionDates, filters: { period, year, servantId } }), [youth, servants, attendance, today, attendanceRange, loadedSessionDates, period, year, servantId]);
  const session = data.sessions.find(item => item.date === selectedDate) ?? data.sessions.at(-1);
  const chart = useRef<HTMLDivElement>(null);
  const activeBar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const viewport = chart.current, button = activeBar.current;
    if (!viewport || !button) return;
    const viewportBox = viewport.getBoundingClientRect(), buttonBox = button.getBoundingClientRect();
    viewport.scrollTo({ left: viewport.scrollLeft + buttonBox.left - viewportBox.left - (viewport.clientWidth - buttonBox.width) / 2 });
  }, [session?.date]);
  const hasFilters = period !== '12' || year !== 'all' || servantId !== 'all';
  const draftCount = Object.values(attendanceDrafts).reduce((sum, draft) => sum + Object.keys(draft).length, 0);
  const pendingAttendance = pendingOperations.some(operation => operation.kind === 'attendance');
  const [attentionLimit, setAttentionLimit] = useState(6);
  const attention = attentionValue === 'missing' ? 'missing' : attentionValue === 'unrecorded' ? 'unrecorded' : 'absence';
  const attentionRows = attention === 'absence' ? data.needsFollowUp : attention === 'missing' ? data.missingProfiles : data.noRecords;
  const reportRows = useMemo(() => {
    const query = normalizeArabic(search.trim());
    return data.members.filter(row => !query || normalizeArabic(row.youth.name).includes(query)).sort((a, b) => {
      if (sortValue === 'name') return a.youth.name.localeCompare(b.youth.name, 'ar');
      if (sortValue === 'rate') return (b.attendanceRate ?? -1) - (a.attendanceRate ?? -1) || b.recorded - a.recorded || a.youth.name.localeCompare(b.youth.name, 'ar');
      return b.absenceStreak - a.absenceStreak || b.unrecorded - a.unrecorded || a.youth.name.localeCompare(b.youth.name, 'ar');
    });
  }, [data.members, search, sortValue]);

  function resetFilters() { setPeriod('12'); setYear('all'); setServant('all'); setDate(''); setVisibleCount(20); }
  function exportReport() {
    try {
      const url = URL.createObjectURL(new Blob([analyticsCsv(reportRows)], { type: 'text/csv;charset=utf-8;' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `youth-analytics-${data.start}-${data.end}.csv`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`تم تجهيز تقرير ${n(reportRows.length)} مخدوماً للتنزيل.`);
    } catch { setMessage('تعذر تنزيل التقرير. حاول مرة أخرى من المتصفح.'); }
  }

  return <div className="min-w-0 space-y-4 pb-32 sm:space-y-5">
    <section className="overflow-hidden rounded-3xl border border-sky-200 bg-gradient-to-l from-sky-100 via-white to-white p-4 sm:p-6 dark:border-sky-900 dark:from-sky-950 dark:via-slate-900 dark:to-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-xl"><div className="mb-2 flex items-center gap-2 text-xs font-bold text-sky-800 dark:text-sky-200 sm:text-sm"><BarChart3 aria-hidden="true" className="h-4 w-4" />صورة أوضح للخدمة</div>
          <h2 className="text-xl font-bold leading-snug text-slate-950 dark:text-white sm:text-3xl">لوحة التحليلات</h2>
          <p className={`mt-2 ${muted}`}>الحضور وبيانات المخدومين في مكان واحد.</p>
        </div>
        <p className="rounded-xl border border-sky-200 bg-white/80 px-3 py-2 text-xs leading-5 text-slate-700 dark:border-sky-800 dark:bg-slate-900/80 dark:text-slate-200">بيانات المخدومين حتى<br /><strong>{formatBirthDate(today)}</strong></p>
      </div>
    </section>

    <nav aria-label="أقسام التحليلات" className="grid grid-cols-4 gap-1 rounded-2xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
      {[['analytics-attendance', 'الحضور'], ['analytics-youth', 'المخدومون'], ['analytics-report', 'التقرير'], ['analytics-history-export', 'Excel']].map(([id, label]) => <a key={id} href={`#${id}`} className="flex min-h-11 min-w-0 items-center justify-center rounded-xl px-1 text-center text-xs font-bold text-sky-800 hover:bg-sky-50 dark:text-sky-200 dark:hover:bg-slate-800 sm:text-sm">{label}</a>)}
    </nav>

    <section aria-label="مرشحات التحليلات" className={panel}>
      <fieldset><legend className="mb-2 text-sm font-bold">فترة تحليل الحضور</legend>
        <div className="grid grid-cols-3 gap-2">{([{ value: '4', label: 'آخر ٤ جمع' }, { value: '12', label: 'آخر ١٢ جمعة' }, { value: 'year', label: 'السنة الدراسية' }] as const).map(option => <button key={option.value} type="button" aria-pressed={period === option.value} onClick={() => { setPeriod(option.value); setDate(''); setVisibleCount(20); }} className={`min-h-12 min-w-0 rounded-xl border px-2 py-2 text-xs font-bold leading-5 sm:px-4 sm:text-sm ${period === option.value ? 'border-sky-800 bg-sky-800 text-white dark:border-sky-600 dark:bg-sky-700' : 'border-slate-300 hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-800'}`}>{option.label}</button>)}</div>
      </fieldset>
      <details className="mt-3 rounded-xl bg-slate-50 px-3 dark:bg-slate-800/50"><summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">تصفية الفصل والخادم<span className="mt-1 block break-words text-xs font-normal leading-6 text-slate-600 dark:text-slate-300">{year === 'all' ? 'كل الفصول' : schoolYearLabel(year)} · {servantId === 'all' ? 'كل الخدام' : servantId === 'unassigned' ? 'بدون خادم مسؤول' : servants.find(servant => servant.id === servantId)?.name}</span></summary><div className="grid gap-3 pb-3 sm:grid-cols-2">
        <label className="text-sm font-bold" htmlFor="analytics-year">الفصل<select id="analytics-year" className="form-control mt-1 font-normal" value={year} onChange={event => { setYear(event.target.value); setVisibleCount(20); }}><option value="all">كل الفصول</option>{ANALYTICS_YEARS.map(value => <option key={value} value={value}>{schoolYearLabel(value)}</option>)}</select></label>
        <label className="text-sm font-bold" htmlFor="analytics-servant">الخادم المسؤول<select id="analytics-servant" className="form-control mt-1 font-normal" value={servantId} onChange={event => { setServant(event.target.value); setVisibleCount(20); }}><option value="all">كل الخدام</option><option value="unassigned">بدون خادم مسؤول</option>{servants.map(servant => <option key={servant.id} value={servant.id}>{servant.name}</option>)}</select></label>
      </div></details>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className={muted}>{data.dates.length ? <>{formatBirthDate(data.start)} — {formatBirthDate(data.end)} · {n(data.dates.length)} جمعة</> : 'لا توجد جمع في الفترة الحالية.'}</p>{hasFilters && <button type="button" className="min-h-11 text-sm font-bold text-sky-800 underline dark:text-sky-200" onClick={resetFilters}>إعادة ضبط المرشحات</button>}</div>
    </section>

    {(status !== 'online' || data.loadedCount < data.sessions.length || draftCount > 0 || pendingAttendance) && <div role="status" className="space-y-1 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
      {status !== 'online' && <p>تُعرض آخر بيانات متاحة على الجهاز. اتصل بالإنترنت وأكمل المزامنة لتحديث الأرقام.</p>}
      {data.loadedCount < data.sessions.length && <p>تم تحميل {n(data.loadedCount)} من {n(data.sessions.length)} جلسات. الجلسات غير المحملة مستبعدة من الحسابات.</p>}
      {(draftCount > 0 || pendingAttendance) && <p>المسودات والتعديلات التي تنتظر تأكيد الحفظ لا تُحتسب كحضور مؤكد. أكمل الحفظ والمزامنة لمراجعة النتيجة النهائية.</p>}
    </div>}

    {!data.members.length && <div className={`${panel} text-center`}><h3 className="font-bold">لا توجد بيانات لهذه المجموعة</h3><p className={`mt-2 ${muted}`}>راجع المرشحات أو أضف المخدومين وابدأ تسجيل الحضور لظهور التحليلات.</p><div className="mt-3 flex flex-wrap justify-center gap-2">{hasFilters && <button type="button" className="btn-secondary" onClick={resetFilters}>عرض كل المخدومين</button>}<button type="button" className="btn-secondary" onClick={onOpenDirectory}>فتح دليل المخدومين</button></div></div>}

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Metric label="المخدومون النشطون" value={n(data.active.length)} detail="العدد الحالي بعد تطبيق مرشحات الفصل والخادم" icon={<Users className="h-5 w-5" />} accent />
      <Metric label="نسبة الحضور المؤكد" value={rate(data.total.attendanceRate)} detail={`${n(data.total.present)} حضور من ${n(data.total.eligible)} فرصة حضور مؤهلة في الفترة`} icon={<CalendarCheck className="h-5 w-5" />} />
      <Metric label="اكتمال تسجيل الحضور" value={rate(data.total.recordingRate)} detail={`${n(data.total.recorded)} حالة مسجلة · ${n(data.total.unrecorded)} غير مسجلة`} icon={<ClipboardCheck className="h-5 w-5" />} />
      <Metric label="يحتاجون افتقاداً" value={n(data.needsFollowUp.length)} detail="٣ جمع متتالية أو أكثر مسجلة كغياب حتى آخر جلسة" icon={<HeartHandshake className="h-5 w-5" />} />
    </div>

    <HistoryExportPanel />

    <Section id="analytics-attendance" title="الحضور عبر الأسابيع" description="اختر جمعة لعرض تفاصيلها. اسحب الرسم أفقياً لمراجعة الأسابيع الأقدم.">
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-2 text-xs">{statuses.map(item => <span className="flex items-center gap-1.5" key={item.key}><span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${item.color}`} />{item.label}</span>)}</div>
      {data.sessions.length ? <>
        <div ref={chart} dir="ltr" className="overflow-x-auto overscroll-x-contain pb-3" tabIndex={0} role="group" aria-label="رسم توزيع الحضور الأسبوعي، يمكن تمريره أفقياً">
          <div className="flex min-w-full gap-1.5">{data.sessions.map(item => <button type="button" ref={session?.date === item.date ? activeBar : undefined} key={item.date} aria-pressed={session?.date === item.date} aria-label={`${formatBirthDate(item.date)}: ${item.loaded ? `حاضر ${n(item.present)}، غائب ${n(item.absent)}، معتذر ${n(item.excused)}، غير مسجل ${n(item.unrecorded)}` : 'الجلسة غير محملة'}`} onClick={() => setDate(item.date)} className={`flex min-h-48 min-w-14 flex-1 flex-col items-center justify-end rounded-xl border px-1 pb-2 pt-3 text-center sm:min-h-60 ${session?.date === item.date ? 'border-sky-700 bg-sky-50 dark:border-sky-400 dark:bg-sky-950/40' : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
            <span className="mb-2 text-xs font-bold tabular-nums">{item.loaded ? rate(item.attendanceRate) : '—'}</span>
            <span aria-hidden="true" className="flex h-28 w-7 flex-col-reverse overflow-hidden rounded-md bg-slate-100 dark:bg-slate-800 sm:h-36">{item.loaded && statuses.map(itemStatus => <span key={itemStatus.key} className={`w-full shrink-0 ${itemStatus.color}`} style={{ height: `${item.eligible ? item[itemStatus.key] / item.eligible * 100 : 0}%` }} />)}{!item.loaded && <span className="grid h-full place-items-center text-xs text-slate-500">؟</span>}</span>
            <span dir="rtl" className="mt-2 whitespace-nowrap text-xs leading-4 text-slate-600 dark:text-slate-300">{formatShortDateArabic(item.date)}</span>
          </button>)}</div>
        </div>
        {session && <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-950/40">
          <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold">جلسة {formatBirthDate(session.date)}</h4><button type="button" className="min-h-11 text-sm font-bold text-sky-800 underline dark:text-sky-200" onClick={() => onOpenAttendance(session.date)}>فتح سجل الجلسة</button></div>
          {session.loaded ? <><div className="my-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{statuses.map(item => <p key={item.key} className={`text-sm ${item.text}`}>{item.label} <strong className="mr-1 tabular-nums">{n(session[item.key])}</strong></p>)}</div><p className={muted}>المؤهلون: {n(session.eligible)} · اكتمال التسجيل: {rate(session.recordingRate)}{session.pending > 0 && ` · ${n(session.pending)} حالات تنتظر المزامنة`}</p></> : <p className={muted}>هذه الجلسة غير محملة. افتح سجلها أثناء الاتصال لتحميل البيانات.</p>}
        </div>}
      </> : <p className={muted}>لم تبدأ جلسات هذه السنة الدراسية بعد.</p>}
      <p className="mt-3 text-xs leading-6 text-slate-600 dark:text-slate-300">النسبة = الحضور المؤكد ÷ جميع فرص الحضور المؤهلة في الجلسات المحملة. غير المسجل حالة مستقلة، وليس غياباً. تظهر «—» عند عدم وجود أي حالات مسجلة.</p>
    </Section>

    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="ملخص الفترة" description="الأعداد التالية تمثل حالات حضور عبر الجلسات، وقد يتكرر المخدوم في أكثر من جمعة.">
        <div className="space-y-3">{statuses.map(item => <div key={item.key}><div className="mb-1 flex justify-between gap-2 text-sm"><span>{item.label}</span><strong>{n(data.total[item.key])}</strong></div><div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={`h-full rounded-full ${item.color}`} style={{ width: `${data.total.eligible ? data.total[item.key] / data.total.eligible * 100 : 0}%` }} /></div></div>)}</div>
        <p className="mt-4 border-t border-slate-200 pt-3 text-sm dark:border-slate-700">حضر مرة واحدة على الأقل: <strong>{n(data.uniqueAttendees)}</strong> مخدوماً مختلفاً.</p>
      </Section>
      <Section title="مقارنة الفصول" description="عدد المخدومين حالياً، ونسبة الحضور في الفترة بحسب الفصل المسجل بتاريخ كل جلسة.">
        <div className="space-y-4">{data.classes.map(item => <div key={item.year}><div className="mb-2 flex flex-wrap justify-between gap-2 text-sm"><strong>{item.year === 'unknown' ? 'فصل غير موثق' : schoolYearLabel(item.year)}</strong><span>{n(item.count)} مخدوماً · حضور {rate(item.attendanceRate)}</span></div><StatusBar counts={item} /><p className="mt-1 text-xs leading-5 text-slate-600 dark:text-slate-300">حاضر {n(item.present)} من {n(item.eligible)} فرصة · التسجيل {rate(item.recordingRate)}</p></div>)}</div>
      </Section>
    </div>

    <Section title="من يحتاج الخطوة القادمة؟" description="افتح ملف المخدوم من القائمة لمراجعة بياناته والتواصل معه.">
      <div className="mb-3 grid grid-cols-3 gap-2">{[
        { id: 'absence', label: 'غياب متصل', count: data.needsFollowUp.length }, { id: 'missing', label: 'بيانات ناقصة', count: data.missingProfiles.length }, { id: 'unrecorded', label: 'بلا سجل في الفترة', count: data.noRecords.length },
      ].map(item => <button type="button" key={item.id} aria-pressed={attention === item.id} onClick={() => { setAttention(item.id); setAttentionLimit(6); }} className={`min-h-16 min-w-0 rounded-xl border px-1 py-2 text-xs leading-5 sm:text-sm ${attention === item.id ? 'border-sky-800 bg-sky-800 font-bold text-white' : 'border-slate-300 dark:border-slate-600'}`}>{item.label}<span className="block text-base font-bold tabular-nums">{n(item.count)}</span></button>)}</div>
      <div className="grid gap-2 sm:grid-cols-2">{attentionRows.slice(0, attentionLimit).map(row => <YouthLink key={row.youth.id} row={row} onOpenYouth={onOpenYouth} detail={attention === 'absence' ? `${n(row.absenceStreak)} جمع غياب متصل مسجل` : attention === 'missing' ? `ينقصه: ${row.missing.join('، ')}` : `${n(row.eligible)} جلسات مؤهلة بلا تسجيل؛ لا يعني ذلك الغياب`} />)}</div>
      {!attentionRows.length && <p className="rounded-xl bg-slate-50 p-4 text-sm leading-6 text-slate-600 dark:bg-slate-800 dark:text-slate-300">{attention === 'absence' ? 'لا توجد حالات غياب متصل مؤكدة بهذه المرشحات. راجع اكتمال التسجيل قبل الاستنتاج.' : attention === 'missing' ? 'لا توجد بيانات ناقصة في الحقول المعروضة لهذه المجموعة.' : 'لا توجد حالات بلا سجل ضمن الجلسات المحملة لهذه المجموعة.'}</p>}
      {attentionRows.length > attentionLimit && <button type="button" className="btn-secondary mt-3" onClick={() => setAttentionLimit(count => count + 12)}>عرض المزيد ({n(attentionRows.length - attentionLimit)})</button>}
    </Section>

    <section id="analytics-youth" aria-labelledby="youth-data-title" className="scroll-mt-24 space-y-4">
      <div><h3 id="youth-data-title" className="text-lg font-bold">بيانات المخدومين الآن</h3><p className={muted}>التوزيع العمري واكتمال البيانات والتكليفات للمخدومين النشطين حالياً، حسب المرشحات.</p></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{[
        { label: 'انضموا منذ بداية الفترة', value: data.joined }, { label: 'أُرشفوا منذ بداية الفترة', value: data.left }, { label: 'إجمالي المؤرشفين', value: data.archived }, { label: 'لم يحن انضمامهم', value: data.future },
      ].map(item => <div key={item.label} className={panel}><p className="text-xs leading-5 text-slate-600 dark:text-slate-300">{item.label}</p><p className="mt-2 text-2xl font-bold tabular-nums">{n(item.value)}</p></div>)}</div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="التوزيع العمري" description="العمر المكتمل اليوم، من تواريخ الميلاد الصحيحة المسجلة فقط.">
          <div className="space-y-3">{data.ageGroups.map(item => <div key={item.label} className="flex items-center gap-3 text-sm"><span className="w-20 shrink-0">{item.label}</span><div aria-hidden="true" className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={`h-full rounded-full ${item.label === 'غير معروف' ? 'bg-slate-400' : 'bg-sky-600'}`} style={{ width: `${data.active.length ? item.count / data.active.length * 100 : 0}%` }} /></div><strong className="min-w-6 text-left tabular-nums">{n(item.count)}</strong></div>)}</div>
        </Section>
        <Section title="اكتمال بيانات الملفات" description="قد ينقص الملف الواحد أكثر من حقل؛ الأعداد لا تُجمع كعدد أشخاص.">
          <div className="space-y-3">{data.missingCounts.map(item => <div key={item.label}><div className="mb-1 flex flex-wrap justify-between gap-2 text-sm"><span>{item.label}</span><strong>{n(data.active.length - item.count)} / {n(data.active.length)}</strong></div><div aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-emerald-600" style={{ width: `${data.active.length ? (data.active.length - item.count) / data.active.length * 100 : 0}%` }} /></div><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{item.count ? `عدد الملفات التي ينقصها الحقل: ${n(item.count)}` : data.active.length ? 'مكتمل لكل المخدومين المعروضين' : 'لا يوجد مخدومون في هذه المجموعة'}</p></div>)}</div>
        </Section>
      </div>
    </section>

    <div className="grid gap-5 lg:grid-cols-2">
      <Section title="توزيع المسؤولية على الخدام" description="التكليف الحالي وعدد المخدومين النشطين، مع ملخص حضورهم في الفترة.">
        {data.assignments.length ? <div className="space-y-4">{data.assignments.map(item => <div key={item.id}><div className="flex flex-wrap justify-between gap-2 text-sm"><strong className="break-words">{item.name}</strong><span>{n(item.count)} مخدوماً</span></div><div aria-hidden="true" className="my-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${data.active.length ? item.count / data.active.length * 100 : 0}%` }} /></div><p className="text-xs leading-5 text-slate-600 dark:text-slate-300">الحضور {rate(item.attendanceRate)} · التسجيل {rate(item.recordingRate)} · حاضر {n(item.present)} / {n(item.eligible)}</p></div>)}</div> : <p className={muted}>لا توجد تكليفات أو سجلات لهذه المجموعة.</p>}
        <p className="mt-4 text-xs leading-6 text-slate-600 dark:text-slate-300">يعكس التكليف الحالي، ولا يمثل سجل التكليفات السابقة أو تقييماً لأداء الخادم.</p>
      </Section>
      <Section title="أعياد الميلاد القريبة" description={`${n(data.birthdays.length)} في الثلاثين يوماً القادمة، بما فيها اليوم.`} action={<button type="button" className="min-h-11 text-sm font-bold text-sky-800 underline dark:text-sky-200" onClick={onOpenBirthdays}>كل أعياد الميلاد</button>}>
        {data.birthdays.length ? <div className="space-y-2">{data.birthdays.slice(0, 5).map(birthday => <button key={birthday.youth.id} type="button" onClick={() => onOpenYouth(birthday.youth.id)} className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-slate-200 p-3 text-right hover:bg-sky-50 dark:border-slate-700 dark:hover:bg-slate-800"><Cake aria-hidden="true" className={`h-5 w-5 shrink-0 ${birthday.daysUntil === 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-sky-700 dark:text-sky-300'}`} /><span className="min-w-0 flex-1"><strong className="block break-words text-sm">{birthday.youth.name}</strong><span className="text-xs text-slate-600 dark:text-slate-300">{formatBirthDate(birthday.nextBirthday)}</span></span><span className="text-xs font-bold text-sky-800 dark:text-sky-200">{birthday.daysUntil === 0 ? 'اليوم' : `بعد ${n(birthday.daysUntil)} يوم`}</span></button>)}</div> : <p className={muted}>لا توجد أعياد ميلاد مسجلة خلال الثلاثين يوماً القادمة لهذه المجموعة.</p>}
        <p className="mt-3 text-xs leading-6 text-slate-600 dark:text-slate-300">موعد ٢٩ فبراير يُعرض في ٢٨ فبراير في السنوات غير الكبيسة.</p>
      </Section>
    </div>

    <Section id="analytics-report" title="تقرير كل مخدوم" description="هذا التقرير للفترة والمرشحات الحالية. للسجل عبر جميع السنوات، استخدم تصدير Excel الكامل أعلاه." action={<button type="button" className="btn-secondary" disabled={!reportRows.length} onClick={exportReport}><Download aria-hidden="true" className="h-4 w-4" />CSV للفترة الحالية</button>}>
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="text-sm font-bold" htmlFor="analytics-search"><span className="mb-1 flex items-center gap-2"><Search aria-hidden="true" className="h-4 w-4" />ابحث بالاسم</span><input id="analytics-search" type="search" className="form-control font-normal" value={search} onChange={event => { setSearch(event.target.value); setVisibleCount(20); }} placeholder="اسم المخدوم" /></label>
        <label className="text-sm font-bold" htmlFor="analytics-sort">الترتيب<select id="analytics-sort" className="form-control mt-1 font-normal" value={sortValue === 'name' || sortValue === 'rate' ? sortValue : 'attention'} onChange={event => { setSort(event.target.value); setVisibleCount(20); }}><option value="attention">الأكثر احتياجاً للمراجعة</option><option value="name">الاسم</option><option value="rate">الأعلى حضوراً</option></select></label>
      </div>
      <p className={`mb-3 ${muted}`}>عرض {n(Math.min(visibleCount, reportRows.length))} من {n(reportRows.length)} · ملف CSV يشمل كل نتائج البحث الحالية.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:hidden" aria-label="بطاقات تقرير المخدومين">{reportRows.slice(0, visibleCount).map(row => <article key={row.youth.id} className="min-w-0 rounded-2xl border border-slate-200 p-3 dark:border-slate-700">
        <button type="button" className="min-h-11 w-full break-words text-right text-base font-bold text-sky-800 underline decoration-sky-200 underline-offset-4 dark:text-sky-200" onClick={() => onOpenYouth(row.youth.id)}>{row.youth.name}</button>
        <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">{row.currentYear ? schoolYearLabel(row.currentYear) : 'فصل غير موثق'}{!row.active && ' · مؤرشف'}</p>
        {row.absenceStreak >= 3 && <p className="mt-1 text-xs font-bold leading-6 text-rose-800 dark:text-rose-200">غياب متصل مسجل: {n(row.absenceStreak)} جمع</p>}
        <dl className="my-3 grid grid-cols-4 gap-1 rounded-xl bg-slate-50 py-2 text-center dark:bg-slate-800/70">{statuses.map(item => <div key={item.key}><dt className={`text-xs leading-5 ${item.text}`}>{item.label}</dt><dd className="text-lg font-bold tabular-nums">{n(row[item.key])}</dd></div>)}</dl>
        <dl className="grid grid-cols-2 gap-2 text-xs leading-6"><div><dt className="text-slate-600 dark:text-slate-300">الحضور المؤكد</dt><dd className="text-base font-bold tabular-nums">{rate(row.attendanceRate)}</dd></div><div><dt className="text-slate-600 dark:text-slate-300">اكتمال التسجيل</dt><dd className="text-base font-bold tabular-nums">{rate(row.recordingRate)}</dd></div></dl>
        <p className="mt-2 text-xs leading-5 text-slate-600 dark:text-slate-300">{n(row.eligible)} فرص حضور مؤهلة في الفترة</p>
      </article>)}</div>
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700 lg:block" tabIndex={0} role="region" aria-label="تقرير حضور المخدومين التفصيلي">
        <table className="w-full min-w-[700px] text-right text-sm">
          <caption className="sr-only">تقرير الحضور من {data.start} إلى {data.end} بعد تطبيق المرشحات. النسبة من جميع الفرص المؤهلة المحملة.</caption>
          <thead className="bg-slate-50 text-slate-700 dark:bg-slate-800 dark:text-slate-200"><tr>{['المخدوم / الفصل الحالي', 'حاضر', 'غائب', 'معتذر', 'غير مسجل', 'نسبة الحضور', 'اكتمال التسجيل'].map(label => <th key={label} scope="col" className="px-3 py-3 font-bold">{label}</th>)}</tr></thead>
          <tbody>{reportRows.slice(0, visibleCount).map(row => <tr key={row.youth.id} className="border-t border-slate-200 dark:border-slate-700"><th scope="row" className="min-w-48 px-3 py-2 font-normal"><button type="button" className="min-h-11 text-right font-bold text-sky-800 underline decoration-sky-200 underline-offset-4 dark:text-sky-200" onClick={() => onOpenYouth(row.youth.id)}>{row.youth.name}</button><span className="block pb-1 text-xs text-slate-600 dark:text-slate-300">{row.currentYear ? schoolYearLabel(row.currentYear) : 'فصل غير موثق'}{!row.active && ' · مؤرشف'}{row.absenceStreak >= 3 && ` · غياب متصل ${n(row.absenceStreak)}`}</span></th><td className="px-3 py-3 tabular-nums">{n(row.present)}</td><td className="px-3 py-3 tabular-nums">{n(row.absent)}</td><td className="px-3 py-3 tabular-nums">{n(row.excused)}</td><td className="px-3 py-3 tabular-nums">{n(row.unrecorded)}</td><td className="px-3 py-3 font-bold tabular-nums">{rate(row.attendanceRate)}</td><td className="px-3 py-3 tabular-nums">{rate(row.recordingRate)}</td></tr>)}</tbody>
        </table>
      </div>
      {!reportRows.length && <div className="p-4 text-center"><p className={muted}>{search ? 'لا توجد أسماء تطابق البحث.' : 'لا يوجد مخدومون أو سجلات ضمن هذه المرشحات.'}</p>{search && <button type="button" className="min-h-11 text-sm underline" onClick={() => setSearch('')}>مسح البحث</button>}</div>}
      {reportRows.length > visibleCount && <button type="button" className="btn-secondary mt-4" onClick={() => setVisibleCount(count => count + 30)}>عرض المزيد ({n(reportRows.length - visibleCount)})</button>}
      {message && <p role="status" className="mt-3 text-sm text-sky-800 dark:text-sky-200">{message}</p>}
    </Section>

    <details className={panel}><summary className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold"><Info aria-hidden="true" className="h-4 w-4" />كيف تُحسب هذه الأرقام؟</summary><div className="mt-2 space-y-2 text-sm leading-7 text-slate-600 dark:text-slate-300">
      <p>تُحسب جلسات الجمعة فقط حتى اليوم بتوقيت القاهرة. السنة الدراسية تبدأ في أول سبتمبر، ويُدرج اليوم إذا كان جمعة، حتى لو لم يكتمل تسجيله بعد.</p>
      <p>تاريخ الانضمام مشمول، وتاريخ الأرشفة غير مشمول في أهلية الحضور. عند غياب تاريخ الانضمام تُفترض العضوية قائمة في الفترة، ويظهر الحقل ضمن البيانات الناقصة.</p>
      <p>تُحسب الفصول بتاريخ كل جلسة من السجل الدراسي. عند عدم توفر سجل دراسي يُستخدم الفصل الحالي؛ وعند وجود سجل ينقصه العام المطلوب يظهر «فصل غير موثق». توزيع الخدام يتبع التكليف الحالي.</p>
      <p>نسبة الحضور إجمالي الحضور ÷ إجمالي الفرص المؤهلة، وليست متوسط نسب الأسابيع. اكتمال التسجيل يوضح مقدار البيانات المتاحة، ولا يُحوَّل عدم التسجيل إلى غياب. فرص الجلسات غير المحملة مستبعدة تماماً.</p>
      <p>غياب متصل يعني ٣ جمع متتالية أو أكثر مسجلة صراحةً كغياب حتى آخر جمعة في الفترة. الحالة غير المسجلة أو المعتذرة أو غير المحملة تقطع التسلسل.</p>
      <p>تعرض اللوحة البيانات المتاحة لحسابك وفق صلاحياته. البحث يؤثر على التقرير التفصيلي وتنزيله فقط؛ مرشحات الفترة والفصل والخادم تؤثر على اللوحة كلها، بينما بيانات الملفات تعكس وضعها اليوم.</p>
    </div></details>
  </div>;
}
