import { serviceDate, validDate } from '@/lib/serviceDate';

/** Birthdates are calendar dates, with no timezone or time-of-day component. */
export function birthDateError(value: string, today = serviceDate()): string | null {
  if (!value) return null;
  if (!validDate(value) || value.startsWith('0000-')) return 'اختر تاريخ ميلاد صحيحاً أو اتركه فارغاً إذا كان غير معروف.';
  if (value > today) return 'تاريخ الميلاد لا يمكن أن يكون في المستقبل.';
  return null;
}

export function formatBirthDate(value: string): string {
  if (!validDate(value) || value.startsWith('0000-')) return '';
  return new Intl.DateTimeFormat('ar-EG', {
    timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(`${value}T12:00:00Z`));
}
