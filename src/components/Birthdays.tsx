'use client';

import { useMemo } from 'react';
import { Cake, Phone, MessageCircle, UserRound } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { upcomingBirthdays, type UpcomingBirthday } from '@/lib/birthdays';
import { eligibleYouth } from '@/lib/attendanceModel';
import { birthDateError, formatBirthDate } from '@/lib/birthdate';
import { normalizeEgyptianMobile } from '@/lib/contactPresentation';
import { normalizeArabic } from '@/lib/arabicUtils';
import { schoolYearLabel } from '@/lib/utils';
import { useUrlState } from '@/lib/useUrlState';

const ranges = [
  { value: '7', label: 'خلال ٧ أيام' },
  { value: '30', label: 'خلال ٣٠ يوماً' },
  { value: '90', label: 'خلال ٩٠ يوماً' },
  { value: 'all', label: 'كل الأعياد القادمة' },
];

function timingLabel(days: number): string {
  if (days === 0) return 'عيد ميلاده اليوم';
  if (days === 1) return 'غداً';
  if (days === 2) return 'بعد يومين';
  return `بعد ${new Intl.NumberFormat('ar-EG').format(days)} ${days <= 10 ? 'أيام' : 'يوماً'}`;
}

function BirthdayCard({ birthday, onOpenYouth }: { birthday: UpcomingBirthday; onOpenYouth: (id: string) => void }) {
  const { youth, nextBirthday, daysUntil, turningAge } = birthday;
  const phone = normalizeEgyptianMobile(youth.phone);
  const isToday = daysUntil === 0;
  return <article className={`space-y-3 rounded-2xl border p-4 ${isToday ? 'border-emerald-500 bg-emerald-50 dark:border-emerald-700 dark:bg-emerald-950/30' : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'}`}>
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">{youth.name}</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{schoolYearLabel(youth.school_year)}</p></div>
      <span className={`shrink-0 rounded-lg px-2 py-1 text-sm font-bold ${isToday ? 'bg-emerald-800 text-white' : 'bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200'}`}>{timingLabel(daysUntil)}</span>
    </div>
    <p className="text-sm text-slate-700 dark:text-slate-200"><time dateTime={nextBirthday}>{formatBirthDate(nextBirthday)}</time>{turningAge > 0 && <> · يتم {new Intl.NumberFormat('ar-EG').format(turningAge)} سنة</>}</p>
    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
      {phone && <>
        <a href={`tel:+${phone}`} aria-label={`اتصال بـ ${youth.name}`} className="btn-secondary"><Phone className="h-4 w-4" aria-hidden="true" />اتصال</a>
        <a href={`https://wa.me/${phone}`} target="_blank" rel="noopener noreferrer" aria-label={`واتساب مع ${youth.name}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-800 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-900"><MessageCircle className="h-4 w-4" aria-hidden="true" />واتساب</a>
      </>}
      {!phone && <p className="text-sm text-slate-600 dark:text-slate-300">رقم هاتف صحيح غير متوفر.</p>}
      <button type="button" className="btn-secondary" onClick={() => onOpenYouth(youth.id)} aria-label={`عرض بيانات ${youth.name}`}><UserRound className="h-4 w-4" aria-hidden="true" />الملف</button>
    </div>
  </article>;
}

export function Birthdays({ onOpenYouth, onOpenDirectory }: { onOpenYouth: (id: string) => void; onOpenDirectory: () => void }) {
  const { youth, today } = useApp(s => ({ youth: s.youth, today: s.today }));
  const [rangeValue, setRange] = useUrlState('birthdayRange', '30');
  const [search, setSearch] = useUrlState('birthdaySearch', '');
  const range = ranges.some(item => item.value === rangeValue) ? rangeValue : '30';
  const birthdays = useMemo(() => upcomingBirthdays(youth, today, range === 'all' ? undefined : Number(range)), [youth, today, range]);
  const missingCount = useMemo(() => eligibleYouth(youth, today).filter(person => !person.birth_date || birthDateError(person.birth_date, today)).length, [youth, today]);
  const filtered = useMemo(() => birthdays.filter(item => normalizeArabic(item.youth.name).includes(normalizeArabic(search.trim()))), [birthdays, search]);
  const todayBirthdays = filtered.filter(item => item.daysUntil === 0);
  const upcoming = filtered.filter(item => item.daysUntil > 0);
  const observedLeapBirthday = filtered.some(item => item.youth.birth_date?.endsWith('02-29') && item.nextBirthday.endsWith('02-28'));

  return <div className="space-y-4 pb-28">
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Cake className="h-6 w-6 text-sky-700 dark:text-sky-400" aria-hidden="true" />أعياد الميلاد</h2>
      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">أعياد ميلاد المخدومين النشطين، مرتبة من الأقرب. التواريخ محسوبة حسب يوم الخدمة في القاهرة.</p>
    </section>
    <section aria-label="تصفية أعياد الميلاد" className="space-y-3">
      <fieldset><legend className="mb-2 text-sm font-bold">اعرض الأعياد القادمة</legend><div className="flex flex-wrap gap-2">{ranges.map(item => <button key={item.value} type="button" aria-pressed={range === item.value} onClick={() => setRange(item.value)} className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${range === item.value ? 'border-sky-800 bg-sky-800 text-white' : 'border-slate-300 bg-white text-slate-800 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100'}`}>{item.label}</button>)}</div></fieldset>
      <label htmlFor="birthday-search" className="block text-sm font-bold">ابحث عن مخدوم<input id="birthday-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="ابحث بالاسم" className="form-control mt-1" /></label>
      <p role="status" className="text-sm text-slate-600 dark:text-slate-300">{filtered.length} مخدوم في الفترة المختارة{todayBirthdays.length > 0 && ` · ${todayBirthdays.length} عيد ميلاد اليوم`}</p>
    </section>
    {todayBirthdays.length > 0 && <section aria-labelledby="birthdays-today-heading" className="space-y-3"><h3 id="birthdays-today-heading" className="text-lg font-bold text-emerald-900 dark:text-emerald-200">أعياد ميلاد اليوم</h3><div className="grid gap-3 md:grid-cols-2">{todayBirthdays.map(item => <BirthdayCard key={item.youth.id} birthday={item} onOpenYouth={onOpenYouth} />)}</div></section>}
    {upcoming.length > 0 && <section aria-labelledby="birthdays-upcoming-heading" className="space-y-3"><h3 id="birthdays-upcoming-heading" className="text-lg font-bold">القادم قريباً</h3><div className="grid gap-3 md:grid-cols-2">{upcoming.map(item => <BirthdayCard key={item.youth.id} birthday={item} onOpenYouth={onOpenYouth} />)}</div></section>}
    {filtered.length === 0 && <div className="space-y-3 rounded-2xl border border-dashed border-slate-300 p-5 text-center dark:border-slate-600"><p className="font-bold">{search.trim() ? 'لا توجد نتائج تطابق البحث في هذه الفترة.' : 'لا توجد أعياد ميلاد مسجلة في هذه الفترة.'}</p><div className="flex flex-wrap justify-center gap-2">{search.trim() && <button type="button" className="btn-secondary" onClick={() => setSearch('')}>مسح البحث</button>}{range !== 'all' && <button type="button" className="btn-secondary" onClick={() => setRange('all')}>عرض كل الأعياد القادمة</button>}<button type="button" className="btn-secondary" onClick={onOpenDirectory}>إضافة تواريخ الميلاد من الدليل</button></div></div>}
    {missingCount > 0 && <aside className="rounded-xl border border-slate-200 p-3 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">لم يُسجّل تاريخ ميلاد صحيح لـ {missingCount} من المخدومين النشطين. <button type="button" onClick={onOpenDirectory} className="min-h-11 px-1 font-bold text-sky-800 underline dark:text-sky-300">تحديث البيانات من الدليل</button></aside>}
    {observedLeapBirthday && <p className="text-sm text-slate-600 dark:text-slate-300">تُعرض مواليد ٢٩ فبراير في ٢٨ فبراير خلال السنوات غير الكبيسة.</p>}
  </div>;
}
