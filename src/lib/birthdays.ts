import type { Youth } from '@/types/database';
import { birthDateError } from '@/lib/birthdate';
import { dateDistance, validDate } from '@/lib/serviceDate';

export interface UpcomingBirthday {
  youth: Youth;
  nextBirthday: string;
  daysUntil: number;
  turningAge: number;
}

function observedBirthday(birthDate: string, year: number): string {
  const prefix = String(year).padStart(4, '0');
  const candidate = `${prefix}-${birthDate.slice(5)}`;
  // The service observes leap-day birthdays on February 28 in non-leap years.
  return birthDate.endsWith('-02-29') && !validDate(candidate) ? `${prefix}-02-28` : candidate;
}

/** Calendar dates use the supplied Cairo business date; no local timezone is consulted. */
export function upcomingBirthdays(youth: Youth[], today: string, withinDays = Number.POSITIVE_INFINITY): UpcomingBirthday[] {
  if (!validDate(today) || today.startsWith('0000-') || Number.isNaN(withinDays) || withinDays < 0) return [];
  const currentYear = Number(today.slice(0, 4));
  const upcoming: UpcomingBirthday[] = [];

  for (const member of youth) {
    if ((member.joined_on && member.joined_on > today) || (member.left_on && member.left_on <= today)) continue;
    const birthDate = member.birth_date;
    if (!birthDate || birthDateError(birthDate, today)) continue;

    let birthdayYear = currentYear;
    let nextBirthday = observedBirthday(birthDate, birthdayYear);
    if (nextBirthday < today) nextBirthday = observedBirthday(birthDate, ++birthdayYear);
    if (!validDate(nextBirthday)) continue;
    const daysUntil = dateDistance(nextBirthday, today);
    if (daysUntil > withinDays) continue;
    upcoming.push({ youth: member, nextBirthday, daysUntil, turningAge: birthdayYear - Number(birthDate.slice(0, 4)) });
  }

  return upcoming.sort((a, b) => a.daysUntil - b.daysUntil || a.youth.name.localeCompare(b.youth.name, 'ar'));
}
