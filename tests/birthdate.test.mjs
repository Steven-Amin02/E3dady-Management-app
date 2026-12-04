import assert from 'node:assert/strict';
import test from 'node:test';
import { source } from './load-source.mjs';

const { birthDateError, formatBirthDate } = source('src/lib/birthdate.ts');

test('birthdates allow unknown dates and real leap days, but reject invalid or future dates', () => {
  const today = '2026-12-05';
  for (const value of ['', '2012-02-29', today]) assert.equal(birthDateError(value, today), null, value);
  for (const value of ['0000-01-01', '2013-02-29', '2012-02-30', '2012-13-01', '12/05/2012', '2012-01-01T00:00:00Z', '2026-12-06']) assert.ok(birthDateError(value, today), value);
});

test('birthdates display the same calendar day in every browser timezone', () => {
  const originalZone = process.env.TZ;
  try {
    const expected = formatBirthDate('2012-02-29');
    assert.match(expected, /٢٩/);
    assert.match(expected, /٢٠١٢/);
    for (const zone of ['UTC', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Africa/Cairo']) {
      process.env.TZ = zone;
      assert.equal(formatBirthDate('2012-02-29'), expected, zone);
    }
    assert.equal(formatBirthDate('2013-02-29'), '');
  } finally {
    if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone;
  }
});
