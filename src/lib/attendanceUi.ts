import { precedingFriday, validDate } from '@/lib/serviceDate';

/** Open the last session that has actually started, including the weekend grace window. */
export function defaultAttendanceDate(today: string): string {
  return precedingFriday(today, true);
}

export function isAttendanceDateLoaded(
  date: string,
  range?: { from: string; to: string },
  loadedDates: string[] = [],
): boolean {
  return loadedDates.includes(date) || Boolean(range && validDate(range.from) && validDate(range.to) && date >= range.from && date <= range.to);
}
