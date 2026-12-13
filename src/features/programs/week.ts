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

/** Concurrent offline assignments can claim the same day. Break ties by
 * occurrence ID so reordering or renaming never changes the winning workout. */
export function resolveWeek(
  entries: Omit<WeeklyEntry, 'weekdays'>[],
): WeeklyEntry[] {
  const winners = new Map<number, string>();
  for (const { item } of entries) {
    for (const day of item.weekdays ?? []) {
      const current = winners.get(day);
      if (!current || item.id < current) winners.set(day, item.id);
    }
  }
  return entries.map((entry) => ({
    ...entry,
    weekdays: (entry.item.weekdays ?? [])
      .filter((day) => winners.get(day) === entry.item.id)
      .sort((a, b) => a - b),
  }));
}
