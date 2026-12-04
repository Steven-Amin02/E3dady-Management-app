import type { AttendanceStatus } from '@/types/database';
import { formatDateArabic } from '@/lib/utils';

export type ContactAudience = 'youth' | 'guardian';

/** Mobile numbers are stored in several common Egyptian formats, including Arabic digits. */
export function normalizeEgyptianMobile(phone: string): string {
  const western = phone
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x6f0))
    .trim();
  if (!western || !/^[+\d\s().-]+$/.test(western) || (western.includes('+') && !/^\+[^+]+$/.test(western))) return '';
  let digits = western.replace(/\D/g, '');
  if (digits.startsWith('0020')) digits = digits.slice(2);
  else if (digits.startsWith('01')) digits = `2${digits}`;
  else if (/^1[0125]\d{8}$/.test(digits)) digits = `20${digits}`;
  return /^201[0125]\d{8}$/.test(digits) ? digits : '';
}

export function isValidEgyptianMobile(phone: string): boolean {
  return Boolean(normalizeEgyptianMobile(phone));
}

export function followUpMessage({ name, lastFridayDate, lastFridayStatus, audience = 'youth' }: {
  name: string;
  lastFridayDate: string;
  lastFridayStatus: AttendanceStatus | 'unrecorded';
  audience?: ContactAudience;
}): string {
  const absence = lastFridayStatus === 'absent'
    ? `وحشتنا في لقاء الجمعة (${formatDateArabic(lastFridayDate)}).\n`
    : '';
  if (audience === 'guardian') {
    return `سلام ومحبة، مع حضرتك فريق خدمة إعدادي بالكنيسة.\nحابين نطمن على ${name} وعلى الأسرة، ونعرف لو نقدر نساعد في أي شيء.\nيسعدنا تواصلكم معنا، وربنا يبارك أيامكم.`;
  }
  return `سلام ومحبة يا ${name} 🌿\n${absence}حبيت أطمن عليك وعلى أخبارك ودراستك. لو محتاج أي مساعدة إحنا موجودين.\nمستنيين نشوفك بكل محبة في اجتماع إعدادي.`;
}
