import assert from 'node:assert/strict';
import test from 'node:test';
import { source } from './load-source.mjs';
const { normalizeEgyptianMobile, isValidEgyptianMobile, followUpMessage } = source('src/lib/contactPresentation.ts');

test('contact links accept complete Egyptian mobile formats and Arabic digits only', () => {
  for (const phone of ['01012345678', '+20 101 234 5678', '00201012345678', '٠١٠١٢٣٤٥٦٧٨', '۰۱۰۱۲۳۴۵۶۷۸', '(010) 1234-5678']) {
    assert.equal(normalizeEgyptianMobile(phone), '201012345678', phone);
  }
  for (const phone of ['', '123', '0101234567', '01312345678', '01012345678abc', '010+12345678', '++201012345678']) {
    assert.equal(isValidEgyptianMobile(phone), false, phone);
  }
});

test('messages assert absence only when that meeting actually records an absence', () => {
  const input = { name: 'مينا', lastFridayDate: '2026-10-23' };
  assert.match(followUpMessage({ ...input, lastFridayStatus: 'absent' }), /وحشتنا في لقاء الجمعة/);
  for (const lastFridayStatus of ['present', 'excused', 'unrecorded']) {
    assert.doesNotMatch(followUpMessage({ ...input, lastFridayStatus }), /وحشتنا|غاب|الجمعة الماضية/);
  }
  const guardian = followUpMessage({ ...input, lastFridayStatus: 'absent', audience: 'guardian' });
  assert.match(guardian, /على مينا وعلى الأسرة/);
  assert.doesNotMatch(guardian, /يا مينا|وحشتنا/);
});
