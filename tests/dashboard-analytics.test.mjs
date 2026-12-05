import assert from 'node:assert/strict';
import test from 'node:test';
import { source } from './load-source.mjs';

const { analyticsDates, analyticsCsv, buildDashboardAnalytics } = source('src/lib/dashboardAnalytics.ts');
const { parseAppTab } = source('src/lib/navigation.ts');
const member = (id, extra = {}) => ({ id, name: id, phone: '', school_year: '1st Prep', assigned_servant_id: null, notes: '', ...extra });
const row = (id, date, status = 'present', extra = {}) => ({ id: `${id}/${date}`, youth_id: id, session_date: date, status, recorded_by: null, ...extra });
const fridays = ['2026-11-13', '2026-11-20', '2026-11-27', '2026-12-04'];
const input = (extra = {}) => ({
  youth: [member('a')], servants: [], attendance: [], today: '2026-12-05',
  attendanceRange: { from: fridays[0], to: '2026-12-05' }, loadedSessionDates: [],
  filters: { period: '4', year: 'all', servantId: 'all' }, ...extra,
});

test('periods contain only Fridays through the Cairo reference date, including Friday itself', () => {
  assert.deepEqual(analyticsDates('2026-12-05', '4').dates, fridays);
  assert.equal(analyticsDates('2026-12-04', '12').dates.at(-1), '2026-12-04');
  assert.equal(analyticsDates('2026-12-03', '4').dates.at(-1), '2026-11-27');
  assert.equal(analyticsDates('2026-12-05', 'year').dates[0], '2026-09-04');
  assert.equal(analyticsDates('2026-09-01', 'year').dates.length, 0);
  assert.equal(analyticsDates('2026-08-31', 'year').start, '2025-09-01');
  assert.deepEqual(analyticsDates('invalid', '4').dates, []);
  assert.equal(parseAppTab('analytics'), 'analytics');
});

test('unknown records are distinct from absence and rates use eligible opportunities rather than recorded-only totals', () => {
  const data = buildDashboardAnalytics(input({ youth: [member('a'), member('b')], attendance: [row('a', fridays[0]), row('b', fridays[0], 'absent'), row('a', fridays[1], 'excused')] }));
  assert.equal(data.total.eligible, 8);
  assert.equal(data.total.present, 1);
  assert.equal(data.total.absent, 1);
  assert.equal(data.total.excused, 1);
  assert.equal(data.total.unrecorded, 5);
  assert.equal(data.total.attendanceRate, 13);
  assert.equal(data.total.recordingRate, 38);
  assert.equal(data.uniqueAttendees, 1);
  assert.equal(data.total.present + data.total.absent + data.total.excused + data.total.unrecorded, data.total.eligible);
});

test('membership boundaries include joining and exclude departure, preserving archived history', () => {
  const data = buildDashboardAnalytics(input({
    youth: [member('new', { joined_on: fridays[1] }), member('archived', { left_on: fridays[1] }), member('future', { joined_on: '2026-12-06' })],
    attendance: [row('new', fridays[0]), row('new', fridays[1]), row('archived', fridays[0]), row('archived', fridays[1]), row('future', fridays[0])],
  }));
  assert.equal(data.total.eligible, 4);
  assert.equal(data.total.present, 2);
  assert.equal(data.active.length, 1);
  assert.equal(data.archived, 1);
  assert.equal(data.future, 1);
  assert.equal(data.joined, 1);
  assert.equal(data.left, 1);
  assert.deepEqual(data.members.map(item => item.youth.id).sort(), ['archived', 'new']);
});

test('unloaded sessions are excluded even if some cached rows exist; individually loaded sessions count', () => {
  const data = buildDashboardAnalytics(input({ attendanceRange: { from: fridays[2], to: fridays[2] }, loadedSessionDates: [fridays[3]], attendance: fridays.map(date => row('a', date)) }));
  assert.equal(data.loadedCount, 2);
  assert.equal(data.total.eligible, 2);
  assert.equal(data.total.present, 2);
  assert.equal(data.sessions[0].loaded, false);
  assert.equal(data.sessions[0].eligible, 0);
  const none = buildDashboardAnalytics(input({ attendanceRange: { from: '', to: '' } }));
  assert.equal(none.total.attendanceRate, null);
  assert.equal(none.total.recordingRate, null);
  assert.equal(none.noRecords.length, 0);
});

test('pending rows do not count as confirmed attendance and an empty register has an unknown rate', () => {
  const data = buildDashboardAnalytics(input({ attendance: [row('a', fridays[3], 'present', { pending: true })] }));
  assert.equal(data.total.present, 0);
  assert.equal(data.total.pending, 1);
  assert.equal(data.total.unrecorded, 4);
  assert.equal(data.total.attendanceRate, null);
  assert.equal(data.total.recordingRate, 0);
  assert.equal(data.noRecords.length, 1);
});

test('three explicit consecutive absences trigger follow-up; unknown, excused, pending, and unloaded Fridays break it', () => {
  const absences = fridays.slice(1).map(date => row('a', date, 'absent'));
  assert.equal(buildDashboardAnalytics(input({ attendance: absences })).needsFollowUp[0].absenceStreak, 3);
  for (const last of [undefined, row('a', fridays[3], 'excused'), row('a', fridays[3], 'absent', { pending: true })]) {
    const data = buildDashboardAnalytics(input({ attendance: [...absences.slice(0, 2), ...(last ? [last] : [])] }));
    assert.equal(data.needsFollowUp.length, 0);
  }
  assert.equal(buildDashboardAnalytics(input({ attendance: absences, attendanceRange: { from: fridays[0], to: fridays[2] } })).needsFollowUp.length, 0);
  assert.equal(buildDashboardAnalytics(input({ youth: [member('a', { left_on: '2026-12-05' })], attendance: absences })).needsFollowUp.length, 0);
});

test('historical class filters use academic-year history and missing history stays unclassified', () => {
  const y = member('a', { school_year: '2nd Prep', school_year_history: { '2025-09-01': '1st Prep', '2026-09-01': '2nd Prep' } });
  const old = row('a', '2026-08-28');
  const state = input({ today: '2026-09-05', youth: [y], attendance: [old, row('a', '2026-09-04')], attendanceRange: { from: '2026-08-01', to: '2026-09-05' }, filters: { period: '4', year: '1st Prep', servantId: 'all' } });
  const data = buildDashboardAnalytics(state);
  assert.equal(data.active.length, 0);
  assert.equal(data.total.eligible, 3);
  assert.equal(data.total.present, 1);
  assert.equal(data.classes[0].year, '1st Prep');
  const unknown = buildDashboardAnalytics(input({ youth: [member('a', { school_year_history: {} })], attendance: [row('a', fridays[3])] }));
  assert.equal(unknown.classes.find(item => item.year === 'unknown').present, 1);
});

test('servant and class filters scope both current profiles and historical attendance', () => {
  const data = buildDashboardAnalytics(input({
    youth: [member('a', { assigned_servant_id: 's' }), member('b'), member('c', { assigned_servant_id: 's', school_year: '2nd Prep' })],
    servants: [{ id: 's', name: 'خادم', phone: '', role: 'servant' }], attendance: [row('a', fridays[3]), row('b', fridays[3]), row('c', fridays[3])],
    filters: { period: '4', year: '1st Prep', servantId: 's' },
  }));
  assert.deepEqual(data.active.map(y => y.id), ['a']);
  assert.equal(data.total.present, 1);
  assert.equal(data.total.eligible, 4);
  assert.equal(data.assignments[0].count, 1);
  assert.equal(data.assignments[0].present, 1);
  assert.deepEqual(data.members.map(item => item.youth.id), ['a']);
});

test('profile completeness and age distribution use only active youths and valid dates and phones', () => {
  const data = buildDashboardAnalytics(input({
    youth: [member('today', { birth_date: '2013-12-05', phone: '+201012345678', joined_on: '2026-12-05', assigned_servant_id: 's' }),
      member('tomorrow', { birth_date: '2013-12-06' }), member('bad', { birth_date: '2030-12-05', phone: '123', assigned_servant_id: 'missing' }),
      member('archived', { left_on: '2026-12-05' })], servants: [{ id: 's', name: 'خادم', phone: '', role: 'servant' }],
  }));
  assert.equal(data.active.length, 3);
  assert.equal(data.ageGroups.find(group => group.label === '١٣ سنة').count, 1);
  assert.equal(data.ageGroups.find(group => group.label === '١٢ سنة').count, 1);
  assert.equal(data.ageGroups.find(group => group.label === 'غير معروف').count, 1);
  assert.equal(data.ageGroups.reduce((sum, group) => sum + group.count, 0), 3);
  assert.equal(data.birthdays.length, 2);
  assert.equal(data.missingProfiles.length, 2);
  assert.equal(data.missingCounts.find(item => item.label === 'خادم مسؤول').count, 2);
});

test('weighted rate is calculated from total opportunities; duplicates and unrelated dates do not inflate it', () => {
  const data = buildDashboardAnalytics(input({ youth: [member('a'), member('b', { joined_on: fridays[3] })], attendance: [row('a', fridays[0], 'absent'), row('a', fridays[0], 'present'), row('a', '2026-12-03'), row('a', '2026-12-11'), row('unknown', fridays[0]), row('b', fridays[3], 'absent')] }));
  assert.equal(data.total.eligible, 5);
  assert.equal(data.total.recorded, 2);
  assert.equal(data.total.attendanceRate, 20);
  assert.equal(data.total.recordingRate, 40);
  assert.equal(data.classes.reduce((sum, item) => sum + item.eligible, 0), data.total.eligible);
  assert.equal(data.assignments.reduce((sum, item) => sum + item.present, 0), data.total.present);
});

test('CSV preserves Arabic and quoted names, neutralizes spreadsheet formulas, and represents unknown rates as blanks', () => {
  const data = buildDashboardAnalytics(input({ youth: [member('a', { name: '=HYPERLINK("unsafe")' }), member('b', { name: 'مينا، "اسم"' }), member('c', { name: '\t+1' })] }));
  const csv = analyticsCsv(data.members);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=HYPERLINK(""unsafe"")"'));
  assert.ok(csv.includes('"مينا، ""اسم"""'));
  assert.ok(csv.includes('"\'\t+1"'));
  assert.ok(csv.includes(',"","0","0"'));
});

test('aggregation does not mutate inputs and calendar arithmetic is independent of host timezone', () => {
  const state = input({ youth: [Object.freeze(member('a'))], attendance: Object.freeze([Object.freeze(row('a', fridays[3]))]) });
  Object.freeze(state.youth);
  const previousZone = process.env.TZ;
  try {
    for (const zone of ['UTC', 'America/Los_Angeles', 'Asia/Tokyo']) {
      process.env.TZ = zone;
      assert.equal(buildDashboardAnalytics(state).total.attendanceRate, 25);
    }
  } finally {
    if (previousZone === undefined) delete process.env.TZ; else process.env.TZ = previousZone;
  }
});
