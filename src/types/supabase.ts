import type { Attendance, Servant, Youth, ServiceSchedule, FollowUpLog, DailyFollowUpTask } from './database';
import type { PushDelivery } from '@/lib/pushDelivery';
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];
type Shape<Row> = { [Key in keyof Row]: Row[Key] };
type Table<Row> = { Row: Shape<Row>; Insert: Partial<Shape<Row>>; Update: Partial<Shape<Row>>; Relationships: [] };

// Kept alongside the versioned migration. Regenerate with `supabase gen types typescript`
// against the deployed schema after applying migrations (see README).
export interface Database {
  public: {
    Tables: {
      servants: Table<Servant & { auth_user_id: string | null; created_at: string }>;
      youth: Table<Youth & { created_at: string }>;
      attendance: Table<Attendance & { version: number; created_at: string }>;
      service_schedules: Table<ServiceSchedule & { created_at: string }>;
      follow_up_logs: Table<FollowUpLog & { created_at: string }>;
      daily_follow_up_tasks: Table<DailyFollowUpTask>;
      youth_school_years: Table<{ youth_id: string; academic_year_start: string; school_year: string }>;
    };
    Views: Record<string, never>;
    Functions: {
      record_attendance_changes: { Args: { p_operation_id: string; p_changes: Json; p_audit_category?: string; p_audit_notes?: string }; Returns: Json };
      record_follow_up: { Args: { p_operation_id: string; p_youth_id: string; p_method: string; p_outcome: string; p_notes: string; p_contacted_at: string }; Returns: Json };
      claim_daily_follow_up_task: { Args: { p_youth_id: string }; Returns: DailyFollowUpTask[] };
      promote_academic_year: { Args: Record<string, never>; Returns: Json };
      get_push_settings: { Args: { p_endpoint?: string }; Returns: Json };
      save_push_subscription: { Args: { p_subscription: Json }; Returns: undefined };
      remove_push_subscription: { Args: { p_endpoint: string }; Returns: undefined };
      claim_daily_push: { Args: { p_limit?: number }; Returns: PushDelivery[] };
      finish_daily_push: { Args: { p_id: string; p_token: string; p_result: string }; Returns: boolean };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
