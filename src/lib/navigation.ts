export const APP_TABS = ['followup', 'attendance', 'youth', 'schedule', 'birthdays', 'analytics', 'servants'] as const;
export type AppTab = typeof APP_TABS[number];

export function parseAppTab(value: string | null): AppTab {
  return APP_TABS.includes(value as AppTab) ? value as AppTab : 'followup';
}

export function updateQueryValue(search: string, key: string, value: string): string {
  const params = new URLSearchParams(search);
  if (value) params.set(key, value); else params.delete(key);
  const result = params.toString();
  return result ? `?${result}` : '';
}
