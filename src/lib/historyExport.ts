import type { SupabaseClient } from '@supabase/supabase-js';
import type { Attendance, DailyFollowUpTask, FollowUpLog, Servant, ServiceSchedule, Youth } from '@/types/database';
import type { Database } from '@/types/supabase';

export class HistoryExportError extends Error {}

export interface HistorySnapshot {
  youth: Youth[];
  servants: Omit<Servant, 'auth_user_id'>[];
  attendance: Attendance[];
  followUps: (FollowUpLog & { contacted_at?: string | null })[];
  schedules: ServiceSchedule[];
  schoolYears: { youth_id: string; academic_year_start: string; school_year: string }[];
  tasks: DailyFollowUpTask[];
  startedAt: string;
  exportedAt: string;
}

/** Read to an empty page, even when the project's response cap is smaller than our page size. */
export async function collectHistoryPages<T>(
  read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  signal?: AbortSignal,
): Promise<T[]> {
  const result: T[] = [];
  for (let offset = 0; ; ) {
    signal?.throwIfAborted();
    const page = await read(offset, offset + 499);
    signal?.throwIfAborted();
    if (page.error) throw page.error;
    if (!page.data) throw new Error('لم تصل بيانات التصدير كاملة. حاول مجدداً.');
    if (!page.data.length) return result;
    result.push(...page.data);
    offset += page.data.length;
  }
}

/** Uses the caller's authenticated client/RLS. There are deliberately no date or dashboard filters. */
export async function fetchHistorySnapshot(client: SupabaseClient<Database>, signal: AbortSignal): Promise<HistorySnapshot> {
  const startedAt = new Date().toISOString();
  const youth = await collectHistoryPages((from, to) => client.from('youth').select('*').order('id').range(from, to).abortSignal(signal), signal);
  const servants = await collectHistoryPages((from, to) => client.from('servants').select('id,name,phone,role,created_at').order('id').range(from, to).abortSignal(signal), signal);
  const attendance = await collectHistoryPages((from, to) => client.from('attendance').select('*').order('id').range(from, to).abortSignal(signal), signal);
  const followUps = await collectHistoryPages((from, to) => client.from('follow_up_logs').select('*').order('id').range(from, to).abortSignal(signal), signal);
  const schedules = await collectHistoryPages((from, to) => client.from('service_schedules').select('*').order('id').range(from, to).abortSignal(signal), signal);
  const schoolYears = await collectHistoryPages((from, to) => client.from('youth_school_years').select('*').order('youth_id').order('academic_year_start').range(from, to).abortSignal(signal), signal);
  const tasks = await collectHistoryPages((from, to) => client.from('daily_follow_up_tasks').select('*').order('id').range(from, to).abortSignal(signal), signal);
  signal.throwIfAborted();
  return { youth, servants, attendance, followUps, schedules, schoolYears, tasks, startedAt, exportedAt: new Date().toISOString() };
}
