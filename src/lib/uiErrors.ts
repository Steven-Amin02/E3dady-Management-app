import { errorMessage } from '@/lib/outbox';

/** Translate common service failures while preserving useful application guidance. */
export function uiError(error: unknown): string {
  const message = errorMessage(error);
  if (/youth_birth_date_not_future/i.test(message)) return 'تاريخ الميلاد لا يمكن أن يكون في المستقبل.';
  if (/birth_date/i.test(message) && /schema cache|column.*does not exist|could not find/i.test(message)) return 'لم يُفعّل حفظ تاريخ الميلاد في الخدمة بعد. تواصل مع مسؤول الخدمة لإكمال التحديث.';
  if (/invalid login credentials/i.test(message)) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة. تحقق منهما أو اطلب استعادة كلمة المرور.';
  if (/email not confirmed/i.test(message)) return 'هذا البريد لم يُفعّل بعد. راجع رسالة التفعيل أو تواصل مع مسؤول الخدمة.';
  if (/rate limit|too many requests|security purposes.*seconds/i.test(message)) return 'طلبات كثيرة في وقت قصير. انتظر قليلاً ثم حاول مرة أخرى.';
  if (/same password|different from.*old|new password should be different/i.test(message)) return 'اختر كلمة مرور جديدة تختلف عن كلمة المرور الحالية.';
  if (/password.*(?:least|minimum|weak)|weak.*password/i.test(message)) return 'كلمة المرور لا تحقق متطلبات الخدمة. استخدم كلمة أطول وأكثر صعوبة في التخمين.';
  if (/expired|invalid.*(?:token|session)|auth session missing|jwt expired/i.test(message)) return 'انتهت صلاحية جلسة الدخول أو الرابط. سجّل الدخول مجدداً أو اطلب رابط استعادة جديداً.';
  if (/failed to fetch|network|fetch failed|load failed/i.test(message)) return 'تعذر الاتصال بالخدمة. تحقق من الإنترنت وحاول مجدداً؛ عملك المحفوظ على الجهاز باقٍ.';
  if (/foreign key|23503|follow.up.*restrict/i.test(message)) return 'هذا السجل مرتبط بتاريخ محفوظ. احتفظ به وأعد توزيع المخدومين بدلاً من حذفه.';
  if (/duplicate key|23505/i.test(message)) return 'يوجد سجل مماثل بالفعل. راجع البيانات الحالية قبل الإضافة.';
  return message;
}
