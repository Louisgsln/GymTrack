import type { Program, ProgramRoutine, Routine } from '../../types/entities';
import { assertValidDiaryDate } from '../nutrition/diaryOperations';

export type WeeklyEntry = {
  program: Program;
  item: ProgramRoutine;
  routine: Routine;
  weekdays: number[];
};

/** ISO weekday of a local calendar date, independent of DST and device offset. */
export function weekdayForDate(date: string): number {
  return new Date(assertValidDiaryDate(date) + 'T00:00:00Z').getUTCDay() || 7;
}

export function shortWeekdays(locale: 'fr' | 'en') {
  const format = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    timeZone: 'UTC',
  });
  // 1 January 2024 was a Monday. The schedule always starts on ISO day 1.
  return Array.from({ length: 7 }, (_, index) => {
    const name = format.format(Date.UTC(2024, 0, index + 1)).replace(/\.$/, '');
    return name.charAt(0).toUpperCase() + name.slice(1);
  });
}

/** Each occurrence owns its weekdays, even when other sessions share them. */
export function resolveWeek(
  entries: Omit<WeeklyEntry, 'weekdays'>[],
): WeeklyEntry[] {
  return entries.map((entry) => ({
    ...entry,
    weekdays: [...(entry.item.weekdays ?? [])].sort((a, b) => a - b),
  }));
}
