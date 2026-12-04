import assert from 'node:assert/strict';
import test from 'node:test';
import { source } from './load-source.mjs';

const { upcomingBirthdays } = source('src/lib/birthdays.ts');
const member = (id, birth_date, extra = {}) => ({ id, name: id, phone: '', school_year: '1st Prep', assigned_servant_id: null, notes: '', birth_date, ...extra });
const summary = results => results.map(({ youth, nextBirthday, daysUntil, turningAge }) => ({ id: youth.id, nextBirthday, daysUntil, turningAge }));

test('birthday windows include today and the final day, with age calculated at that occurrence', () => {
  const youth = [member('outside', '2014-01-05'), member('end', '2013-01-04'), member('today', '2012-12-05'), member('tomorrow', '2010-12-06')];
  assert.deepEqual(summary(upcomingBirthdays(youth, '2026-12-05', 30)), [
    { id: 'today', nextBirthday: '2026-12-05', daysUntil: 0, turningAge: 14 },
    { id: 'tomorrow', nextBirthday: '2026-12-06', daysUntil: 1, turningAge: 16 },
    { id: 'end', nextBirthday: '2027-01-04', daysUntil: 30, turningAge: 14 },
  ]);
  assert.deepEqual(upcomingBirthdays(youth, '2026-12-05', 0).map(result => result.youth.id), ['today']);
});

test('the default includes every next birthday, crossing December and January correctly', () => {
  const youth = [member('already-passed', '2012-12-30'), member('new-year', '2010-01-01'), member('today', '2010-12-31')];
  assert.deepEqual(summary(upcomingBirthdays(youth, '2026-12-31')), [
    { id: 'today', nextBirthday: '2026-12-31', daysUntil: 0, turningAge: 16 },
    { id: 'new-year', nextBirthday: '2027-01-01', daysUntil: 1, turningAge: 17 },
    { id: 'already-passed', nextBirthday: '2027-12-30', daysUntil: 364, turningAge: 15 },
  ]);
  assert.equal(upcomingBirthdays(youth, '2026-12-31', 30).length, 2);
});

test('February 29 is observed on February 28 only in non-leap years', () => {
  const youth = [member('leap', '2012-02-29')];
  assert.deepEqual(summary(upcomingBirthdays(youth, '2027-02-28', 0)), [
    { id: 'leap', nextBirthday: '2027-02-28', daysUntil: 0, turningAge: 15 },
  ]);
  assert.deepEqual(summary(upcomingBirthdays(youth, '2027-03-01')), [
    { id: 'leap', nextBirthday: '2028-02-29', daysUntil: 365, turningAge: 16 },
  ]);
  assert.deepEqual(summary(upcomingBirthdays(youth, '2028-02-28', 1)), [
    { id: 'leap', nextBirthday: '2028-02-29', daysUntil: 1, turningAge: 16 },
  ]);
  assert.deepEqual(summary(upcomingBirthdays(youth, '2028-02-29', 0)), [
    { id: 'leap', nextBirthday: '2028-02-29', daysUntil: 0, turningAge: 16 },
  ]);
  assert.deepEqual(summary(upcomingBirthdays([member('century', '2000-02-29')], '2100-02-27', 1)), [
    { id: 'century', nextBirthday: '2100-02-28', daysUntil: 1, turningAge: 100 },
  ]);
});

test('same-day birthdays sort by Arabic name while equal names retain their input order', () => {
  const youth = [member('mina', '2010-12-05', { name: 'مينا' }), member('same-z', '2012-12-05', { name: 'باسم' }),
    member('adam', '2013-12-05', { name: 'آدم' }), member('same-a', '2011-12-05', { name: 'باسم' })];
  assert.deepEqual(upcomingBirthdays(youth, '2026-12-05').map(result => result.youth.id), ['adam', 'same-z', 'same-a', 'mina']);
});

test('unknown, invalid, year-zero and future birthdates and ineligible memberships are excluded', () => {
  const invalidDates = [undefined, null, '', 'not-a-date', '2013-02-29', '2012-02-30', '2012-13-01', '0000-12-05', '2012-12-05T00:00:00Z', '2026-12-06', '2027-01-01'];
  const youth = [
    ...invalidDates.map((date, index) => member(`invalid-${index}`, date)),
    member('already-left', '2012-12-05', { left_on: '2026-12-04' }),
    member('leaves-today', '2012-12-05', { left_on: '2026-12-05' }),
    member('not-yet-joined', '2012-12-05', { joined_on: '2026-12-06' }),
    member('joined-today', '2012-12-05', { joined_on: '2026-12-05' }),
    member('leaves-later', '2012-12-05', { left_on: '2026-12-06' }),
    member('unknown-joining-date', '2012-12-05'),
  ];
  assert.deepEqual(new Set(upcomingBirthdays(youth, '2026-12-05').map(result => result.youth.id)), new Set(['joined-today', 'leaves-later', 'unknown-joining-date']));
});

test('birthday calculation preserves frozen input records and their original references', () => {
  const youth = Object.freeze([Object.freeze(member('later', '2012-12-10')), Object.freeze(member('first', '2013-12-05'))]);
  const before = structuredClone(youth);
  const results = upcomingBirthdays(youth, '2026-12-05');
  assert.deepEqual(youth, before);
  assert.strictEqual(results[0].youth, youth[1]);
  assert.strictEqual(results[1].youth, youth[0]);
});

test('calendar dates and day counts do not drift with browser timezone or daylight-saving changes', () => {
  const youth = [member('april', '2012-04-24'), member('may', '2010-05-01')];
  const originalZone = process.env.TZ;
  try {
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Africa/Cairo']) {
      process.env.TZ = zone;
      assert.deepEqual(summary(upcomingBirthdays(youth, '2026-04-23', 8)), [
        { id: 'april', nextBirthday: '2026-04-24', daysUntil: 1, turningAge: 14 },
        { id: 'may', nextBirthday: '2026-05-01', daysUntil: 8, turningAge: 16 },
      ], zone);
    }
  } finally { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone; }
});

test('invalid reference dates or negative/NaN windows produce no misleading birthday results', () => {
  const youth = [member('today', '2012-12-05')];
  for (const today of ['', '0000-01-01', '2026-02-30', '2026-12-05T00:00:00Z']) assert.deepEqual(upcomingBirthdays(youth, today), []);
  for (const window of [-1, Number.NaN]) assert.deepEqual(upcomingBirthdays(youth, '2026-12-05', window), []);
});
