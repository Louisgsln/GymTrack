import type { Workout } from '../../types/entities';

export type Period = 'ALL' | 'WEEK' | 'MONTH' | 'YEAR' | 'CUSTOM';
export type DateRange = { start: string; end: string };

export function sessionCount(n: number, locale: 'fr' | 'en') {
  const singular = n === 1 || (locale === 'fr' && n === 0);
  return `${n} ${locale === 'fr' ? (singular ? 'séance' : 'séances') : singular ? 'workout' : 'workouts'}`;
}

export function lastDays(today: string, days: number): DateRange {
  const date = parseDay(today)!;
  date.setUTCDate(date.getUTCDate() - days + 1);
  return {
    start: date.getUTCFullYear() < 1 ? '0001-01-01' : civilDay(date),
    end: today,
  };
}

// Civil days use UTC only for arithmetic. Workout instants are first converted
// to the device's local day, so DST never becomes an assumed 24-hour interval.
export function parseDay(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000'))
    return null;
  const date = new Date(`${value}T12:00:00.000Z`);
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
    ? date
    : null;
}
const civilDay = (date: Date) => date.toISOString().slice(0, 10);
export function localDay(instant: string | Date): string {
  const date = typeof instant === 'string' ? new Date(instant) : instant;
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function customRange(start: string, end: string): DateRange | null {
  return parseDay(start) && parseDay(end) && start <= end
    ? { start, end }
    : null;
}
export function periodRange(
  period: Exclude<Period, 'CUSTOM'>,
  anchor: string,
): DateRange | null {
  if (period === 'ALL') return null;
  const date = parseDay(anchor);
  if (!date) throw new Error('INVALID_DAY');
  const end = new Date(date);
  if (period === 'WEEK') {
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    end.setTime(date.getTime());
    end.setUTCDate(end.getUTCDate() + 6);
  } else if (period === 'MONTH') {
    date.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
  } else {
    date.setUTCMonth(0, 1);
    end.setUTCMonth(11, 31);
  }
  return {
    start: date.getUTCFullYear() < 1 ? '0001-01-01' : civilDay(date),
    end: end.getUTCFullYear() > 9999 ? '9999-12-31' : civilDay(end),
  };
}
export function shiftMonth(month: string, offset: number): string | null {
  const date = parseDay(month);
  if (!date) return null;
  date.setUTCMonth(date.getUTCMonth() + offset, 1);
  return date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999
    ? civilDay(date)
    : null;
}
export function shiftPeriod(
  period: 'WEEK' | 'MONTH' | 'YEAR',
  anchor: string,
  direction: number,
): string | null {
  if (period !== 'WEEK')
    return shiftMonth(anchor, direction * (period === 'YEAR' ? 12 : 1));
  const date = parseDay(anchor);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + direction * 7);
  return date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999
    ? civilDay(date)
    : null;
}
export function inRange(day: string, range: DateRange | null) {
  return !range || (day >= range.start && day <= range.end);
}
export function monthIntersects(
  month: string | null,
  range: DateRange | null,
): boolean {
  if (!month) return false;
  const bounds = periodRange('MONTH', month)!;
  return !range || (bounds.start <= range.end && bounds.end >= range.start);
}
export function calendarDays(month: string): (string | null)[] {
  const date = parseDay(month);
  if (!date) return [];
  date.setUTCDate(1);
  date.setUTCDate(1 - ((date.getUTCDay() + 6) % 7));
  return Array.from({ length: 42 }, () => {
    const day =
      date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999
        ? civilDay(date)
        : null;
    date.setUTCDate(date.getUTCDate() + 1);
    return day;
  });
}
export function filterHistory(
  workouts: Workout[],
  range: DateRange | null,
  day: string | null = null,
) {
  return workouts
    .filter((workout) => {
      const key = localDay(workout.startedAt);
      return (
        workout.status === 'FINISHED' &&
        inRange(key, range) &&
        (!day || key === day)
      );
    })
    .sort(
      (a, b) =>
        b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id),
    );
}
export function dayCounts(workouts: Workout[]) {
  const counts = new Map<string, number>();
  for (const workout of workouts) {
    if (workout.status !== 'FINISHED') continue;
    const day = localDay(workout.startedAt);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return counts;
}
export function displayDay(
  day: string,
  locale: string,
  options?: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'UTC',
    ...options,
  }).format(parseDay(day)!);
}
