import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';

const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || '';
const rawKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || '';

function isValidHttpUrl(string: string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = Boolean(
  rawUrl &&
  rawKey &&
  isValidHttpUrl(rawUrl) &&
  !rawUrl.includes('your-project')
);

let client: SupabaseClient<Database> | null = null;
if (isSupabaseConfigured) {
  try {
    client = createClient<Database>(rawUrl, rawKey);
  } catch (err) {
    console.warn('Failed to initialize Supabase client:', err);
    client = null;
  }
}

export const supabase = client;

/** A password update must remain bound to the verified recovery session across tab changes. */
export function createRecoveryClient(): SupabaseClient<Database> {
  if (!isSupabaseConfigured) throw new Error('اتصال الخدمة غير مُعدّ.');
  return createClient<Database>(rawUrl, rawKey, {
    auth: {
      storageKey: `e3dady-recovery-${crypto.randomUUID()}`,
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
