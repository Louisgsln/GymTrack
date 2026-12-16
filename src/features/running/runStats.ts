import type { ActivityEntry } from '../../types/healthProgress';
import { getWeekDates, shiftDiaryDate } from '../nutrition/diaryOperations';

export type RunUnit = 'km' | 'mi';

export interface RunTotals {
  count: number;
  meters: number;
  seconds: number;
  /** Seconds per kilometre, excluding runs without a recorded distance. */
  pace: number | null;
}

export function metersPerUnit(unit: RunUnit): number {
  return unit === 'mi' ? 1609.344 : 1000;
}

export function formatDistance(
  meters: number,
  unit: RunUnit,
  locale: 'fr' | 'en',
  decimals = 2,
): string {
  return (meters / metersPerUnit(unit)).toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function twoDigits(value: number) {
  return String(value).padStart(2, '0');
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const prefix = hours ? `${hours}:${twoDigits(minutes)}` : String(minutes);
  return `${prefix}:${twoDigits(total % 60)}`;
}

export function formatPace(secondsPerKm: number | null, unit: RunUnit): string {
  if (
    secondsPerKm === null ||
    !Number.isFinite(secondsPerKm) ||
    secondsPerKm <= 0
  )
    return '—';
  const seconds = Math.round((secondsPerKm * metersPerUnit(unit)) / 1000);
  return `${Math.floor(seconds / 60)}:${twoDigits(seconds % 60)}`;
}

export function paceFor(entry: ActivityEntry): number | null {
  const meters = entry.distanceMeters ?? 0;
  return meters > 0 ? (entry.durationMinutes * 60 * 1000) / meters : null;
}

function totals(
  runs: readonly ActivityEntry[],
  start?: string,
  end?: string,
): RunTotals {
  let count = 0;
  let meters = 0;
  let seconds = 0;
  let timedSeconds = 0;
  for (const run of runs) {
    if (end && run.diaryDate >= end) continue;
    if (start && run.diaryDate < start) break;
    count++;
    const duration = run.durationMinutes * 60;
    seconds += duration;
    if (run.distanceMeters && run.distanceMeters > 0) {
      meters += run.distanceMeters;
      timedSeconds += duration;
    }
  }
  return {
    count,
    meters,
    seconds,
    pace: meters ? (timedSeconds * 1000) / meters : null,
  };
}

/** Runs must be newest first. The start date is inclusive and the end exclusive. */
export { totals as runTotals };

export function recordedRuns(entries: readonly ActivityEntry[], today: string) {
  return entries
    .filter(
      (entry) =>
        entry.activityType === 'RUNNING' &&
        !entry.deletedAt &&
        entry.diaryDate <= today,
    )
    .sort(
      (a, b) =>
        b.diaryDate.localeCompare(a.diaryDate) ||
        (b.startedAt ?? b.createdAt).localeCompare(
          a.startedAt ?? a.createdAt,
        ) ||
        b.id.localeCompare(a.id),
    );
}

export function runStats(entries: readonly ActivityEntry[], today: string) {
  const runs = recordedRuns(entries, today);
  const monday = getWeekDates(today)[0]!;
  const week = totals(runs, monday);
  const weeks = Array.from({ length: 6 }, (_, index) => {
    const start = shiftDiaryDate(monday, (index - 5) * 7);
    return {
      start,
      ...(start === monday
        ? week
        : totals(runs, start, shiftDiaryDate(start, 7))),
    };
  });

  let longest: ActivityEntry | null = null;
  let fastest: ActivityEntry | null = null;
  let bestPace = Infinity;
  for (const run of runs) {
    const meters = run.distanceMeters ?? 0;
    if (meters > (longest?.distanceMeters ?? 0)) longest = run;
    if (meters < 1000) continue;
    const pace = paceFor(run);
    if (pace !== null && pace < bestPace) {
      fastest = run;
      bestPace = pace;
    }
  }
  return {
    runs,
    week,
    month: totals(runs, today.slice(0, 7) + '-01'),
    all: totals(runs),
    weeks,
    longest,
    fastest,
  };
}
