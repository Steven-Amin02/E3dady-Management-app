import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { replaceSource, source } from './load-source.mjs';
replaceSource('node_modules/server-only/index.js', {});
const { collectHistoryPages, fetchHistorySnapshot, HistoryExportError } = source('src/lib/historyExport.ts');
const { createHistoryWorkbook } = source('src/lib/server/historyWorkbook.ts');
const { addDays } = source('src/lib/serviceDate.ts');
const member = (id, extra = {}) => ({ id, name: `Synthetic ${id}`, phone: '', school_year: '2nd Prep', assigned_servant_id: 's', notes: '', ...extra });
const attendance = (id, youth_id, session_date, status = 'present', extra = {}) => ({ id, youth_id, session_date, status, recorded_by: 's', ...extra });
const snapshot = () => ({
  startedAt: '2026-12-05T10:00:00.000Z', exportedAt: '2026-12-05T10:01:00.000Z',
  youth: [member('a', { name: 'مخدوم تجريبي', phone: '01001234567', birth_date: '2012-02-29' }), member('archived', { left_on: '2024-01-01' }), member('future', { joined_on: '2027-01-01' })],
  servants: [{ id: 's', name: 'خادم تجريبي', phone: '01000000000', role: 'servant' }],
  attendance: [attendance('recent', 'a', '2026-12-04'), attendance('old', 'a', '2019-01-04', 'absent'), attendance('archived-history', 'archived', '2023-09-08', 'excused')],
  followUps: [{ id: 'followup', youth_id: 'archived', servant_id: 's', contact_date: '2023-09-09', method: 'call', outcome: 'exams_study', notes: 'ملاحظات محفوظة', contacted_at: '2023-09-09T10:30:00Z' }],
  schedules: [{ id: 'schedule', date: '2020-01-03', speaker_servant_id: null, speaker_name: 'متكلم خارجي', lesson_title: 'درس محفوظ', activity_notes: '' }],
  schoolYears: [{ youth_id: 'a', academic_year_start: '2026-09-01', school_year: '2nd Prep' }, { youth_id: 'archived', academic_year_start: '2023-09-01', school_year: '1st Prep' }],
  tasks: [{ id: 'task', youth_id: 'a', servant_id: 's', task_date: '2021-01-01', completed_at: null }],
});
const cell = (sheet, row, label) => {
  const header = sheet.getRow(5);
  let column;
  header.eachCell((cell, i) => { if (cell.value === label) column = i; });
  assert.ok(column, `Missing column: ${label}`);
  return sheet.getRow(row).getCell(column);
};

test('pagination continues past server response caps and requests the final empty page', async () => {
  const rows = [1, 2, 3, 4, 5], offsets = [];
  const result = await collectHistoryPages(async from => { offsets.push(from); return { data: rows.slice(from, from + 2), error: null }; });
  assert.deepEqual(result, rows); assert.deepEqual(offsets, [0, 2, 4, 5]);
});

test('a failed or canceled page rejects instead of returning a partial history', async () => {
  await assert.rejects(collectHistoryPages(async from => from ? { data: null, error: new Error('network') } : { data: [1], error: null }), /network/);
  await assert.rejects(collectHistoryPages(async () => ({ data: null, error: null })), /كاملة/);
  const controller = new AbortController();
  await assert.rejects(collectHistoryPages(async () => { controller.abort(); return { data: [1], error: null }; }, controller.signal), error => error.name === 'AbortError');
});

test('full-history reads every operational table without date, school-year, or membership filters', async () => {
  const data = snapshot();
  const tables = { youth: data.youth, servants: data.servants, attendance: data.attendance, follow_up_logs: data.followUps, service_schedules: data.schedules, youth_school_years: data.schoolYears, daily_follow_up_tasks: data.tasks };
  const calls = [];
  const client = { from(table) {
    let offset = 0;
    const query = { select(columns) { calls.push([table, 'select', columns]); return query; }, order() { return query; }, range(from) { offset = from; return query; }, abortSignal() { return Promise.resolve({ data: tables[table].slice(offset, offset + 2), error: null }); } };
    return query;
  } };
  const result = await fetchHistorySnapshot(client, new AbortController().signal);
  assert.equal(result.attendance.length, 3);
  assert.ok(result.attendance.some(row => row.session_date.startsWith('2019')));
  assert.ok(result.youth.some(row => row.left_on));
  assert.equal(new Set(calls.map(call => call[0])).size, 7);
  assert.ok(calls.filter(call => call[0] === 'servants').every(call => !call[2].includes('auth_user_id') && call[2] !== '*'));
});

test('a real XLSX round-trip preserves old attendance, archived profiles, other histories, Arabic, and numeric phone text', async () => {
  const data = snapshot();
  const built = createHistoryWorkbook(data);
  const buffer = await built.xlsx.writeBuffer();
  assert.equal(buffer.subarray(0, 2).toString(), 'PK');
  const saved = new ExcelJS.Workbook(); await saved.xlsx.load(buffer);
  assert.equal(saved.worksheets.length, 10);
  const people = saved.getWorksheet('المخدومون');
  assert.equal(cell(people, 6, 'الاسم').value, 'مخدوم تجريبي');
  assert.equal(cell(people, 6, 'الهاتف').value, '01001234567');
  assert.equal(cell(people, 6, 'الهاتف').numFmt, '@');
  assert.equal(cell(people, 6, 'تاريخ الميلاد').value.toISOString().slice(0, 10), '2012-02-29');
  assert.equal(cell(people, 7, 'الحالة').value, 'مؤرشف');
  assert.equal(cell(people, 8, 'الحالة').value, 'انضمام مستقبلي');
  const records = saved.getWorksheet('الحضور');
  assert.equal(records.rowCount - 5, 3);
  assert.equal(cell(records, 6, 'تاريخ الجلسة').value.toISOString().slice(0, 10), '2019-01-04');
  assert.equal(cell(records, 6, 'الفصل وقت الجلسة').value, 'غير موثق');
  assert.equal(cell(records, 7, 'الفصل وقت الجلسة').value, 'أولى إعدادي');
  assert.equal(cell(records, 8, 'الفصل وقت الجلسة').value, 'ثانية إعدادي');
  assert.equal(cell(saved.getWorksheet('الافتقاد'), 6, 'ملاحظات').value, 'ملاحظات محفوظة');
  assert.equal(cell(saved.getWorksheet('ترتيبات الخدمة'), 6, 'المتكلم').value, 'متكلم خارجي');
  assert.equal(saved.getWorksheet('التكليفات اليومية').rowCount - 5, 1);
  for (const sheet of saved.worksheets) {
    assert.equal(sheet.views[0].rightToLeft, true);
    assert.equal(sheet.views[0].ySplit, 5);
    assert.ok(!sheet.views[0].xSplit);
    assert.ok(sheet.autoFilter);
  }
});

test('Excel stores user text literally, including formula-looking names and notes', async () => {
  const data = snapshot(); data.youth[0].name = '=HYPERLINK("https://unsafe.invalid")'; data.youth[0].notes = '+SUM(1,2)';
  const saved = new ExcelJS.Workbook(); await saved.xlsx.load(await createHistoryWorkbook(data).xlsx.writeBuffer());
  const name = cell(saved.getWorksheet('المخدومون'), 6, 'الاسم');
  assert.equal(name.value, data.youth[0].name); assert.equal(name.formula, undefined);
  assert.equal(cell(saved.getWorksheet('المخدومون'), 6, 'ملاحظات').value, '+SUM(1,2)');
});

test('summary rates reconcile with all-time recorded rows and unknown rates remain blank', () => {
  const workbook = createHistoryWorkbook(snapshot());
  const summary = workbook.getWorksheet('ملخص المخدومين');
  assert.equal(cell(summary, 6, 'حاضر').value, 1);
  assert.equal(cell(summary, 6, 'غائب').value, 1);
  assert.equal(cell(summary, 6, 'الحضور من الحالات المسجلة').value, 0.5);
  assert.equal(cell(summary, 8, 'الحضور من الحالات المسجلة').value, null);
  assert.equal(cell(summary, 8, 'إجمالي الحالات المسجلة').value, 0);
});

test('empty histories still produce valid header-only sheets and long text is never silently truncated', async () => {
  const empty = snapshot();
  for (const key of ['youth', 'servants', 'attendance', 'followUps', 'schedules', 'schoolYears', 'tasks']) empty[key] = [];
  const reopened = new ExcelJS.Workbook(); await reopened.xlsx.load(await createHistoryWorkbook(empty).xlsx.writeBuffer());
  assert.equal(reopened.getWorksheet('الحضور').rowCount, 5);
  const long = snapshot(); long.youth[0].notes = 'x'.repeat(32768);
  assert.throws(() => createHistoryWorkbook(long), error => error instanceof HistoryExportError);
});

test('more than a thousand historical records survive pagination and the saved Excel workbook', async () => {
  const records = Array.from({ length: 1205 }, (_, i) => attendance(`bulk-${i}`, 'a', addDays('2003-01-03', i * 7), i % 2 ? 'present' : 'absent'));
  const fetched = await collectHistoryPages(async from => ({ data: records.slice(from, from + 200), error: null }));
  const data = snapshot(); data.attendance = fetched;
  const saved = new ExcelJS.Workbook(); await saved.xlsx.load(await createHistoryWorkbook(data).xlsx.writeBuffer());
  const history = saved.getWorksheet('الحضور');
  assert.equal(history.rowCount - 5, 1205);
  assert.equal(cell(history, 6, 'معرّف السجل').value, 'bulk-0');
  assert.equal(cell(history, 1210, 'معرّف السجل').value, 'bulk-1204');
});
