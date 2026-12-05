import 'server-only';
import ExcelJS from 'exceljs';
import { HistoryExportError, type HistorySnapshot } from '@/lib/historyExport';
import type { SchoolYear } from '@/types/database';
import { eligibleYouth, schoolYearAt } from '@/lib/attendanceModel';
import { serviceDate, validDate } from '@/lib/serviceDate';
import { schoolYearLabel } from '@/lib/utils';

type Value = string | number | Date | null;
interface Column { label: string; width: number; format?: string }
const col = (label: string, width = 22, format?: string): Column => ({ label, width, format });
const dateColumn = (label: string) => col(label, 18, 'yyyy-mm-dd');
const timeColumn = (label: string) => col(label, 25, 'yyyy-mm-dd hh:mm:ss');
const MAX_ROWS = 1_048_570;
const date = (value?: string | null): Value => value && validDate(value) && value >= '1900-01-01' ? new Date(`${value}T00:00:00Z`) : value || null;
const timestamp = (value?: string | null): Value => value && Number.isFinite(Date.parse(value)) ? new Date(value) : value || null;
const statusLabel = { present: 'حاضر', absent: 'غائب', excused: 'معتذر' };
const outcomeLabels: Record<string, string> = {
  exams_study: 'مذاكرة وامتحانات', illness_health: 'ظروف صحية', travel_relocation: 'سفر', spiritual_lukewarm: 'فتور روحي',
  unreachable: 'لم يرد', family_circumstance: 'ظروف أسرية', encouraged_attending: 'تواصل مشجع',
};

/** All user-provided strings are literal cells, never formulas, hyperlinks, or CSV expressions. */
export function createHistoryWorkbook(snapshot: HistorySnapshot, signal?: AbortSignal) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'خدمة إعدادي';
  workbook.created = new Date(snapshot.exportedAt);
  workbook.modified = new Date(snapshot.exportedAt);
  workbook.calcProperties.fullCalcOnLoad = true;
  const today = serviceDate(new Date(snapshot.exportedAt));
  const youthById = new Map(snapshot.youth.map(y => [y.id, y]));
  const servantById = new Map(snapshot.servants.map(s => [s.id, s]));
  const youthName = (id: string) => youthById.get(id)?.name ?? 'مخدوم غير متاح';
  const servantName = (id?: string | null) => id ? servantById.get(id)?.name ?? 'خادم غير متاح' : 'غير مسند';
  const years = new Map<string, Record<string, SchoolYear>>();
  for (const item of snapshot.schoolYears) {
    const entries = years.get(item.youth_id) ?? {};
    entries[item.academic_year_start] = item.school_year as SchoolYear;
    years.set(item.youth_id, entries);
  }
  const youth = snapshot.youth.map(y => ({ ...y, school_year_history: years.get(y.id) ?? {} }));
  const yearAt = (id: string, sessionDate: string) => {
    const member = youthById.get(id);
    if (!member) return 'غير موثق';
    const year = schoolYearAt({ ...member, school_year_history: years.get(id) ?? {} }, sessionDate);
    return year ? schoolYearLabel(year) : 'غير موثق';
  };

  function addTable(name: string, columns: Column[], rows: Value[][], description = 'جميع السنوات · السجلات المحفوظة المتاحة للحساب') {
    const parts = Math.max(1, Math.ceil(rows.length / MAX_ROWS));
    for (let part = 0; part < parts; part++) {
      signal?.throwIfAborted();
      const sheet = workbook.addWorksheet(parts > 1 ? `${name} ${part + 1}` : name, { views: [{ state: 'frozen', ySplit: 5, rightToLeft: true }] });
      sheet.properties.defaultRowHeight = 18;
      sheet.getColumn(1).width = 3;
      sheet.mergeCells(2, 2, 2, columns.length + 1);
      sheet.getCell(2, 2).value = name;
      sheet.getCell(2, 2).font = { name: 'Tahoma', size: 14, bold: true, color: { argb: 'FF0F172A' } };
      sheet.getRow(2).height = 25;
      sheet.mergeCells(3, 2, 3, columns.length + 1);
      sheet.getCell(3, 2).value = description;
      sheet.getCell(3, 2).font = { name: 'Tahoma', size: 10, color: { argb: 'FF475569' } };
      sheet.getCell(3, 2).alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
      sheet.getRow(3).height = 32;
      columns.forEach((column, i) => {
        sheet.getColumn(i + 2).width = column.width;
        if (column.format) sheet.getColumn(i + 2).numFmt = column.format;
        const cell = sheet.getCell(5, i + 2);
        cell.value = column.label;
        cell.font = { name: 'Tahoma', size: 10, bold: true, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.alignment = { horizontal: 'right', vertical: 'middle', wrapText: true };
      });
      sheet.getRow(5).height = 34;
      const page = rows.slice(part * MAX_ROWS, (part + 1) * MAX_ROWS);
      page.forEach((values, index) => {
        if (index % 500 === 0) signal?.throwIfAborted();
        const row = sheet.getRow(index + 6);
        let lines = 1;
        values.forEach((value, i) => {
          if (typeof value === 'string' && value.length > 32767) throw new HistoryExportError('يوجد نص أطول من الحد الذي يدعمه Excel. لم يُختصر السجل؛ تواصل مع مسؤول الخدمة.');
          const cell = row.getCell(i + 2);
          cell.value = value;
          if (value instanceof Date && !columns[i].format) cell.numFmt = 'yyyy-mm-dd';
          cell.font = { name: 'Tahoma', size: 10, color: { argb: 'FF0F172A' } };
          cell.alignment = { horizontal: typeof value === 'number' ? 'left' : 'right', vertical: 'middle', wrapText: true };
          if (index % 2) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
          if (typeof value === 'string') lines = Math.max(lines, Math.ceil(value.length / Math.max(columns[i].width * 0.8, 10)), value.split('\n').length);
        });
        row.height = Math.min(120, Math.max(18, lines * 15));
      });
      sheet.autoFilter = { from: { row: 5, column: 2 }, to: { row: Math.max(5, page.length + 5), column: columns.length + 1 } };
      sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9, printTitlesRow: '1:5' };
      sheet.headerFooter.oddFooter = '&Lخدمة إعدادي&C&P / &N';
    }
  }

  const savedAttendance = snapshot.attendance.filter(row => !row.pending).sort((a, b) => a.session_date.localeCompare(b.session_date) || a.youth_id.localeCompare(b.youth_id));
  const attendanceByYouth = new Map<string, typeof savedAttendance>();
  const attendanceByDate = new Map<string, typeof savedAttendance>();
  for (const row of savedAttendance) {
    const member = attendanceByYouth.get(row.youth_id) ?? []; member.push(row); attendanceByYouth.set(row.youth_id, member);
    const session = attendanceByDate.get(row.session_date) ?? []; session.push(row); attendanceByDate.set(row.session_date, session);
  }
  addTable('دليل الملف', [col('البند', 35), col('القيمة', 30), col('التوضيح', 75)], [
    ['وقت بدء القراءة (UTC)', snapshot.startedAt, 'قد تتغير السجلات على الخادم أثناء إعداد الملف.'],
    ['وقت اكتمال القراءة (UTC)', snapshot.exportedAt, 'هذا الملف لقطة للسجلات المحفوظة التي قُرئت خلال الفترة أعلاه.'],
    ['المخدومون', snapshot.youth.length, 'كل الملفات المتاحة للحساب، بما فيها المؤرشفة ومن لم يحن انضمامهم.'],
    ['سجلات الحضور', savedAttendance.length, 'كل التواريخ المحفوظة، دون مرشح فصل أو خادم أو فترة من لوحة التحليلات.'],
    ['أول تاريخ حضور محفوظ', date(savedAttendance[0]?.session_date), 'لا نفترض وجود جلسات أو حالات حضور قبل أول سجل متاح.'],
    ['آخر تاريخ حضور محفوظ', date(savedAttendance.at(-1)?.session_date), 'تُصدّر السجلات كما حُفظت، ولا يتحول عدم التسجيل إلى غياب.'],
    ['سجلات الافتقاد', snapshot.followUps.length, 'كل السنوات المتاحة وفق صلاحيات الحساب.'],
    ['تكليفات الافتقاد اليومية', snapshot.tasks.length, 'التكليفات اليومية المتاحة للحساب وفق صلاحياته.'],
    ['ترتيبات الخدمة', snapshot.schedules.length, 'كل الترتيبات المحفوظة.'],
    ['السجل الدراسي', snapshot.schoolYears.length, 'الفصل المسجل لكل مخدوم في كل سنة دراسية.'],
    ['نسبة الحضور في ملخص المخدومين', null, 'الحضور ÷ الحالات المسجلة (حاضر + غائب + معتذر). تُترك النسبة فارغة إذا لم توجد حالات مسجلة.'],
    ['نطاق ملخص الجلسات', null, 'الجلسات التي لها سجلات محفوظة فقط. غير المسجل من العضوية المؤهلة في تاريخ الجلسة، وليس غياباً.'],
    ['تواريخ الانضمام غير المعروفة', null, 'تُعامل العضوية كقائمة عند حساب المؤهلين للجلسة، وتظل تواريخ الانضمام فارغة في دليل المخدومين.'],
    ['البيانات غير المحفوظة', null, 'المسودات والتغييرات التي لم تتأكد مزامنتها غير مشمولة. هذا تصدير تشغيلي وليس نسخة احتياطية كاملة لقاعدة البيانات.'],
  ]);
  addTable('المخدومون', [col('الاسم', 30), col('الهاتف', 20, '@'), col('الفصل الحالي'), dateColumn('تاريخ الميلاد'), dateColumn('تاريخ الانضمام'), dateColumn('تاريخ الأرشفة'), col('الحالة'), col('الخادم المسؤول', 28), timeColumn('آخر تواصل (UTC)'), col('ملاحظات', 60), timeColumn('وقت الإنشاء (UTC)'), col('معرّف المخدوم', 38, '@'), col('معرّف الخادم', 38, '@')],
    snapshot.youth.map(y => [y.name, y.phone, schoolYearLabel(y.school_year), date(y.birth_date), date(y.joined_on), date(y.left_on), y.left_on && y.left_on <= today ? 'مؤرشف' : y.joined_on && y.joined_on > today ? 'انضمام مستقبلي' : 'نشط', servantName(y.assigned_servant_id), timestamp(y.last_contacted_at), y.notes, timestamp(y.created_at), y.id, y.assigned_servant_id]));
  addTable('الحضور', [dateColumn('تاريخ الجلسة'), col('المخدوم', 30), col('معرّف المخدوم', 38, '@'), col('الفصل وقت الجلسة'), col('الحالة'), col('سجّله', 28), col('معرّف مسجّل الحضور', 38, '@'), col('معرّف السجل', 38, '@'), col('الإصدار', 12), timeColumn('وقت الإنشاء (UTC)')],
    savedAttendance.map(row => [date(row.session_date), youthName(row.youth_id), row.youth_id, yearAt(row.youth_id, row.session_date), statusLabel[row.status] ?? row.status, servantName(row.recorded_by), row.recorded_by, row.id, row.version ?? null, timestamp(row.created_at)]));
  addTable('ملخص المخدومين', [col('المخدوم', 30), col('معرّف المخدوم', 38, '@'), col('الفصل الحالي'), col('حاضر', 14), col('غائب', 14), col('معتذر', 14), col('إجمالي الحالات المسجلة', 24), col('الحضور من الحالات المسجلة', 28, '0.0%'), dateColumn('أول سجل'), dateColumn('آخر سجل')],
    snapshot.youth.map(y => {
      const records = attendanceByYouth.get(y.id) ?? [];
      const present = records.filter(row => row.status === 'present').length;
      return [y.name, y.id, schoolYearLabel(y.school_year), present, records.filter(row => row.status === 'absent').length, records.filter(row => row.status === 'excused').length, records.length, records.length ? present / records.length : null, date(records[0]?.session_date), date(records.at(-1)?.session_date)];
    }));
  addTable('ملخص الجلسات', [dateColumn('تاريخ الجلسة'), col('المؤهلون', 16), col('حاضر', 14), col('غائب', 14), col('معتذر', 14), col('غير مسجل', 16), col('سجلات خارج العضوية', 24), col('نسبة الحضور من المؤهلين', 28, '0.0%'), col('اكتمال التسجيل', 22, '0.0%'), col('إجمالي السجلات المحفوظة', 27)],
    [...attendanceByDate].sort(([a], [b]) => a.localeCompare(b)).map(([sessionDate, records]) => {
      const eligible = eligibleYouth(youth, sessionDate), ids = new Set(eligible.map(y => y.id));
      const withinMembership = records.filter(row => ids.has(row.youth_id));
      const present = withinMembership.filter(row => row.status === 'present').length;
      return [date(sessionDate), eligible.length, present, withinMembership.filter(row => row.status === 'absent').length, withinMembership.filter(row => row.status === 'excused').length, Math.max(0, eligible.length - withinMembership.length), records.length - withinMembership.length, withinMembership.length && eligible.length ? present / eligible.length : null, eligible.length ? withinMembership.length / eligible.length : null, records.length];
    }));
  addTable('الافتقاد', [dateColumn('تاريخ التواصل'), col('المخدوم', 30), col('معرّف المخدوم', 38, '@'), col('الخادم', 28), col('معرّف الخادم', 38, '@'), col('وسيلة التواصل'), col('النتيجة', 30), col('ملاحظات', 60), timeColumn('وقت التواصل (UTC)'), timeColumn('وقت الإنشاء (UTC)'), col('معرّف السجل', 38, '@')],
    [...snapshot.followUps].sort((a, b) => a.contact_date.localeCompare(b.contact_date) || a.id.localeCompare(b.id)).map(log => [date(log.contact_date), youthName(log.youth_id), log.youth_id, servantName(log.servant_id), log.servant_id, log.method === 'call' ? 'مكالمة' : 'واتساب', log.outcome ? outcomeLabels[log.outcome] ?? log.outcome : null, log.notes ?? null, timestamp(log.contacted_at), timestamp(log.created_at), log.id]));
  addTable('التكليفات اليومية', [dateColumn('تاريخ التكليف'), col('المخدوم', 30), col('معرّف المخدوم', 38, '@'), col('الخادم', 28), col('معرّف الخادم', 38, '@'), col('الحالة'), timeColumn('اكتمل في (UTC)'), col('معرّف التكليف', 38, '@')],
    [...snapshot.tasks].sort((a, b) => a.task_date.localeCompare(b.task_date) || a.id.localeCompare(b.id)).map(task => [date(task.task_date), youthName(task.youth_id), task.youth_id, servantName(task.servant_id), task.servant_id, task.completed_at ? 'مكتمل' : 'غير مكتمل', timestamp(task.completed_at), task.id]));
  addTable('ترتيبات الخدمة', [dateColumn('تاريخ اللقاء'), col('عنوان الدرس', 45), col('المتكلم', 30), col('معرّف الخادم المتكلم', 38, '@'), col('ملاحظات النشاط', 60), timeColumn('وقت الإنشاء (UTC)'), col('معرّف الترتيب', 38, '@')],
    [...snapshot.schedules].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).map(item => [date(item.date), item.lesson_title, item.speaker_name || servantName(item.speaker_servant_id), item.speaker_servant_id, item.activity_notes, timestamp(item.created_at), item.id]));
  addTable('السجل الدراسي', [col('المخدوم', 30), col('معرّف المخدوم', 38, '@'), dateColumn('بداية السنة الدراسية'), col('الفصل')],
    snapshot.schoolYears.map(item => [youthName(item.youth_id), item.youth_id, date(item.academic_year_start), schoolYearLabel(item.school_year)]));
  addTable('الخدام', [col('اسم الخادم', 30), col('معرّف الخادم', 38, '@'), col('الهاتف', 20, '@'), col('الدور'), timeColumn('وقت الإنشاء (UTC)')], snapshot.servants.map(servant => [servant.name, servant.id, servant.phone, servant.role === 'admin' ? 'مسؤول' : 'خادم', timestamp(servant.created_at)]));
  return workbook;
}
