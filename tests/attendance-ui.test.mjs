import assert from 'node:assert/strict';
import test from 'node:test';
import { source } from './load-source.mjs';

const { defaultAttendanceDate, isAttendanceDateLoaded } = source('src/lib/attendanceUi.ts');
const { generateAcademicFridays, getFridayTurnoutStats, getSessionLifecycleState } = source('src/lib/fridayCalendar.ts');
const { eligibleYouth } = source('src/lib/attendanceModel.ts');

test('attendance opens the Friday that has started throughout its Friday-to-Sunday editing window', () => {
  for (const today of ['2026-12-04', '2026-12-05', '2026-12-06']) {
    const selected = defaultAttendanceDate(today);
    assert.equal(selected, '2026-12-04');
    assert.notEqual(getSessionLifecycleState(selected, new Date(today + 'T12:00:00Z')).state, 'upcoming');
  }
  assert.equal(defaultAttendanceDate('2026-12-07'), '2026-12-04');
  assert.equal(defaultAttendanceDate('2026-12-10'), '2026-12-04');
  assert.equal(defaultAttendanceDate('2027-01-01'), '2027-01-01');
});

test('calendar distinguishes loaded empty records from dates never loaded', () => {
  const range = { from: '2026-09-01', to: '2026-12-04' };
  assert.equal(isAttendanceDateLoaded('2026-12-04', range), true);
  assert.equal(isAttendanceDateLoaded('2026-09-01', range), true);
  assert.equal(isAttendanceDateLoaded('2026-08-28', range), false);
  assert.equal(isAttendanceDateLoaded('2026-12-11', range), false);
  assert.equal(isAttendanceDateLoaded('2026-08-28', range, ['2026-08-28']), true);
  assert.equal(isAttendanceDateLoaded('2026-12-04', { from: '', to: '' }), false);
});

test('full-year calendar retains first and last sessions across year boundaries', () => {
  for (const day of ['2026-09-04', '2026-12-04', '2027-08-27']) {
    const dates = generateAcademicFridays(new Date(day + 'T12:00:00Z')).map(session => session.date);
    assert.equal(dates.length, 52);
    assert.equal(dates[0], '2026-09-04');
    assert.equal(dates.at(-1), '2027-08-27');
  }
});

test('calendar turnout denominator follows historical membership for each Friday', () => {
  const base = { name: 'Synthetic member', phone: '', school_year: '1st Prep', assigned_servant_id: null, notes: '', created_at: '2026-01-01T00:00:00Z' };
  const youth = [{ ...base, id: 'earlier', left_on: '2026-11-30' }, { ...base, id: 'later', joined_on: '2026-12-01' }, { ...base, id: 'also-later', joined_on: '2026-12-01' }, { ...base, id: 'ongoing' }];
  const row = date => ({ id: date, youth_id: 'ongoing', session_date: date, status: 'present', recorded_by: 'servant', version: 1 });
  const earlierTotal = eligibleYouth(youth, '2026-11-27').length;
  const laterTotal = eligibleYouth(youth, '2026-12-04').length;
  assert.equal(earlierTotal, 2);
  assert.equal(laterTotal, 3);
  assert.equal(getFridayTurnoutStats([row('2026-11-27')], earlierTotal, '2026-11-27').percentage, 50);
  assert.equal(getFridayTurnoutStats([row('2026-12-04')], laterTotal, '2026-12-04').percentage, 33);
});
