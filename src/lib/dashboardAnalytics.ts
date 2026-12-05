import type { Attendance, SchoolYear, Servant, Youth } from '@/types/database';
import { attendanceKey, indexAttendance, schoolYearAt } from '@/lib/attendanceModel';
import { isAttendanceDateLoaded } from '@/lib/attendanceUi';
import { academicYearStart, addDays, precedingFriday, validDate } from '@/lib/serviceDate';
import { normalizeEgyptianMobile } from '@/lib/contactPresentation';
import { upcomingBirthdays } from '@/lib/birthdays';

export const ANALYTICS_YEARS: SchoolYear[] = ['1st Prep', '2nd Prep', '3rd Prep'];
export type AnalyticsPeriod = '4' | '12' | 'year';
export interface AnalyticsCounts {
  eligible: number;
  present: number;
  absent: number;
  excused: number;
  unrecorded: number;
  recorded: number;
  pending: number;
  attendanceRate: number | null;
  recordingRate: number | null;
}
export interface AnalyticsFilters {
  period: AnalyticsPeriod;
  year: SchoolYear | 'all';
  servantId: string;
}
export interface AnalyticsInput {
  youth: Youth[];
  servants: Servant[];
  attendance: Attendance[];
  today: string;
  attendanceRange: { from: string; to: string };
  loadedSessionDates: string[];
  filters: AnalyticsFilters;
}
export interface YouthAnalytics extends AnalyticsCounts {
  youth: Youth;
  currentYear: SchoolYear | undefined;
  active: boolean;
  absenceStreak: number;
  missing: string[];
}

const emptyCounts = (): AnalyticsCounts => ({ eligible: 0, present: 0, absent: 0, excused: 0, unrecorded: 0, recorded: 0, pending: 0, attendanceRate: null, recordingRate: null });
const memberOn = (youth: Youth, date: string) => (!youth.joined_on || youth.joined_on <= date) && (!youth.left_on || youth.left_on > date);
const belongsToServant = (youth: Youth, id: string) => id === 'all' || (id === 'unassigned' ? !youth.assigned_servant_id : youth.assigned_servant_id === id);
const belongsToYear = (youth: Youth, date: string, year: string) => year === 'all' || schoolYearAt(youth, date) === year;

function finish(counts: AnalyticsCounts): AnalyticsCounts {
  counts.recorded = counts.present + counts.absent + counts.excused;
  counts.unrecorded = counts.eligible - counts.recorded;
  // An empty register is unknown, not a measured 0% attendance result.
  counts.attendanceRate = counts.recorded && counts.eligible ? Math.round(counts.present / counts.eligible * 100) : null;
  counts.recordingRate = counts.eligible ? Math.round(counts.recorded / counts.eligible * 100) : null;
  return counts;
}

function merge(target: AnalyticsCounts, source: AnalyticsCounts) {
  for (const key of ['eligible', 'present', 'absent', 'excused', 'pending'] as const) target[key] += source[key];
  return finish(target);
}

export function analyticsDates(today: string, period: AnalyticsPeriod): { start: string; end: string; dates: string[] } {
  if (!validDate(today) || today.startsWith('0000-')) return { start: '', end: '', dates: [] };
  const end = precedingFriday(today, true);
  const start = period === 'year' ? academicYearStart(today) : addDays(end, -(Number(period) - 1) * 7);
  const dates: string[] = [];
  for (let date = precedingFriday(start, true); date <= end; date = addDays(date, 7)) if (date >= start) dates.push(date);
  return { start, end, dates };
}

/** Aggregates only loaded Fridays and confirmed rows, preserving membership and historical classes. */
export function buildDashboardAnalytics(input: AnalyticsInput) {
  const { youth, servants, attendance, today, attendanceRange, loadedSessionDates, filters } = input;
  const period = analyticsDates(today, filters.period);
  const index = indexAttendance(attendance);
  const scoped = youth.filter(y => belongsToServant(y, filters.servantId));
  const servantIds = new Set(servants.map(servant => servant.id));
  const active = scoped.filter(y => memberOn(y, today) && belongsToYear(y, today, filters.year));
  const activeIds = new Set(active.map(y => y.id));
  const roster = scoped.filter(y => belongsToYear(y, today, filters.year));
  const birthdays = upcomingBirthdays(active, today, 30);
  const allBirthdays = new Map(upcomingBirthdays(active, today).map(birthday => [birthday.youth.id, birthday]));
  const missing = (y: Youth) => [
    !normalizeEgyptianMobile(y.phone) && 'رقم هاتف صالح',
    !allBirthdays.has(y.id) && 'تاريخ الميلاد',
    (!y.assigned_servant_id || !servantIds.has(y.assigned_servant_id)) && 'خادم مسؤول',
    (!y.joined_on || !validDate(y.joined_on)) && 'تاريخ الانضمام',
  ].filter((label): label is string => typeof label === 'string');
  const members = new Map<string, YouthAnalytics>(scoped.map(y => [y.id, {
    ...emptyCounts(), youth: y, currentYear: schoolYearAt(y, today), active: memberOn(y, today), absenceStreak: 0,
    missing: memberOn(y, today) && belongsToYear(y, today, filters.year) ? missing(y) : [],
  }]));
  const classTotals = new Map<string, AnalyticsCounts>();
  const servantTotals = new Map<string, AnalyticsCounts>();
  const sessions = period.dates.map(date => {
    const loaded = isAttendanceDateLoaded(date, attendanceRange, loadedSessionDates);
    const totals = emptyCounts();
    if (loaded) for (const y of scoped) {
      if (!memberOn(y, date) || !belongsToYear(y, date, filters.year)) continue;
      const row = index.byKey.get(attendanceKey(y.id, date));
      const counts = emptyCounts();
      counts.eligible = 1;
      if (row?.pending) counts.pending = 1;
      else if (row) counts[row.status] = 1;
      finish(counts);
      merge(totals, counts);
      merge(members.get(y.id)!, counts);
      const year = schoolYearAt(y, date) ?? 'unknown';
      const byClass = classTotals.get(year) ?? emptyCounts();
      classTotals.set(year, merge(byClass, counts));
      const servant = y.assigned_servant_id ?? 'unassigned';
      const byServant = servantTotals.get(servant) ?? emptyCounts();
      servantTotals.set(servant, merge(byServant, counts));
    }
    return { ...totals, date, loaded };
  });
  const total = sessions.reduce((sum, session) => merge(sum, session), emptyCounts());
  for (const member of members.values()) {
    if (!member.active || !belongsToYear(member.youth, today, filters.year)) continue;
    for (const session of [...sessions].reverse()) {
      if (!session.loaded || !memberOn(member.youth, session.date) || !belongsToYear(member.youth, session.date, filters.year)) break;
      const row = index.byKey.get(attendanceKey(member.youth.id, session.date));
      if (!row || row.pending || row.status !== 'absent') break;
      member.absenceStreak++;
    }
  }
  const memberRows = [...members.values()].filter(row => row.eligible > 0 || activeIds.has(row.youth.id))
    .sort((a, b) => b.absenceStreak - a.absenceStreak || a.youth.name.localeCompare(b.youth.name, 'ar'));
  const activeRows = memberRows.filter(row => row.active && belongsToYear(row.youth, today, filters.year));
  const classes = [...ANALYTICS_YEARS, ...(classTotals.has('unknown') || active.some(y => !schoolYearAt(y, today)) ? ['unknown'] : [])]
    .filter(year => filters.year === 'all' || filters.year === year)
    .map(year => ({ year, count: active.filter(y => (schoolYearAt(y, today) ?? 'unknown') === year).length, ...(classTotals.get(year) ?? emptyCounts()) }));
  const assignmentKeys = new Set([...active.map(y => y.assigned_servant_id ?? 'unassigned'), ...servantTotals.keys()]);
  const assignments = [...assignmentKeys].map(id => ({
    id, name: id === 'unassigned' ? 'بدون خادم مسؤول' : servants.find(s => s.id === id)?.name ?? 'خادم غير متاح',
    count: active.filter(y => (y.assigned_servant_id ?? 'unassigned') === id).length,
    ...(servantTotals.get(id) ?? emptyCounts()),
  })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar'));
  const ageGroups = [
    { label: 'أقل من ١٢', min: 0, max: 11 }, { label: '١٢ سنة', min: 12, max: 12 },
    { label: '١٣ سنة', min: 13, max: 13 }, { label: '١٤ سنة', min: 14, max: 14 }, { label: '١٥ فأكثر', min: 15, max: Infinity },
  ].map(group => ({ label: group.label, count: active.filter(y => {
    const birthday = allBirthdays.get(y.id);
    const age = birthday ? birthday.turningAge - (birthday.daysUntil === 0 ? 0 : 1) : -1;
    return age >= group.min && age <= group.max;
  }).length }));
  ageGroups.push({ label: 'غير معروف', count: active.filter(y => !allBirthdays.has(y.id)).length });
  const missingCounts = ['رقم هاتف صالح', 'تاريخ الميلاد', 'خادم مسؤول', 'تاريخ الانضمام'].map(label => ({ label, count: activeRows.filter(row => row.missing.includes(label)).length }));
  return {
    ...period, sessions, total, active, members: memberRows, classes, assignments, ageGroups, birthdays, missingCounts,
    archived: roster.filter(y => !!y.left_on && y.left_on <= today).length,
    future: roster.filter(y => !!y.joined_on && y.joined_on > today && (!y.left_on || y.left_on > today)).length,
    joined: roster.filter(y => !!y.joined_on && y.joined_on >= period.start && y.joined_on <= today).length,
    left: roster.filter(y => !!y.left_on && y.left_on >= period.start && y.left_on <= today).length,
    loadedCount: sessions.filter(session => session.loaded).length,
    needsFollowUp: activeRows.filter(row => row.absenceStreak >= 3),
    missingProfiles: activeRows.filter(row => row.missing.length > 0),
    noRecords: activeRows.filter(row => row.eligible > 0 && row.recorded === 0),
    uniqueAttendees: memberRows.filter(row => row.present > 0).length,
  };
}

export type DashboardAnalytics = ReturnType<typeof buildDashboardAnalytics>;

/** Quoting and formula neutralization also apply to names copied from the database. */
export function analyticsCsv(rows: YouthAnalytics[]): string {
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const header = ['الاسم', 'الفصل الحالي', 'الحالة', 'فرص الحضور المحملة', 'حاضر', 'غائب', 'معتذر', 'غير مسجل', 'نسبة الحضور المؤكد %', 'اكتمال التسجيل %', 'غياب متصل'];
  const labels: Record<string, string> = { '1st Prep': 'أولى إعدادي', '2nd Prep': 'ثانية إعدادي', '3rd Prep': 'ثالثة إعدادي' };
  return '\uFEFF' + [header, ...rows.map(row => [row.youth.name, labels[row.currentYear ?? ''] ?? 'غير موثق', row.active ? 'نشط' : 'مؤرشف', row.eligible, row.present, row.absent, row.excused, row.unrecorded, row.attendanceRate ?? '', row.recordingRate ?? '', row.absenceStreak])]
    .map(row => row.map(cell).join(',')).join('\r\n');
}
