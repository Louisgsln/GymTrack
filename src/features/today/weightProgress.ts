import {
  weightEntrySchema,
  type WeightEntry,
} from '../../types/healthProgress';
import { isValidDiaryDate, shiftDiaryDate } from '../nutrition/diaryOperations';

export type TodayWeightProgress = {
  latestKg?: number;
  latestDate?: string;
  /** Calendar offsets from seven days ago (0) through today (7). */
  points: { day: number; kg: number }[];
  deltaKg?: number;
  spanDays?: number;
  targetKg?: number;
  startKg?: number;
  fraction?: number;
};

function compareEntries(a: WeightEntry, b: WeightEntry): number {
  return (
    a.diaryDate.localeCompare(b.diaryDate) ||
    Date.parse(a.loggedAt) - Date.parse(b.loggedAt) ||
    Date.parse(a.updatedAt) - Date.parse(b.updatedAt) ||
    a.revision - b.revision ||
    a.id.localeCompare(b.id)
  );
}

export function buildWeightProgress(
  entries: readonly WeightEntry[],
  diaryDate: string,
  profile?: { weightKg?: number; targetWeightKg?: number } | null,
): TodayWeightProgress {
  const windowStart = shiftDiaryDate(diaryDate, -7);
  const daily = new Map<string, WeightEntry>();
  const kg = weightEntrySchema.shape.weightKg;
  let first: WeightEntry | undefined;
  let latest: WeightEntry | undefined;

  for (const entry of entries) {
    if (
      entry.deletedAt ||
      entry.diaryDate > diaryDate ||
      !isValidDiaryDate(entry.diaryDate) ||
      !Number.isFinite(Date.parse(entry.loggedAt)) ||
      !kg.safeParse(entry.weightKg).success
    )
      continue;

    if (!first || compareEntries(entry, first) < 0) first = entry;
    if (!latest || compareEntries(entry, latest) > 0) latest = entry;
    if (entry.diaryDate < windowStart) continue;
    const previous = daily.get(entry.diaryDate);
    if (!previous || compareEntries(entry, previous) > 0) {
      daily.set(entry.diaryDate, entry);
    }
  }

  const result: TodayWeightProgress = { points: [] };
  for (let day = 0; day <= 7; day++) {
    const entry = daily.get(shiftDiaryDate(windowStart, day));
    if (entry) result.points.push({ day, kg: entry.weightKg });
  }
  if (result.points.length >= 2) {
    const start = result.points[0]!;
    const end = result.points[result.points.length - 1]!;
    result.deltaKg = end.kg - start.kg;
    result.spanDays = end.day - start.day;
  }

  const targetKg = kg.safeParse(profile?.targetWeightKg).data;
  const startKg = kg.safeParse(profile?.weightKg).data ?? first?.weightKg;
  if (targetKg !== undefined) result.targetKg = targetKg;
  if (startKg !== undefined) result.startKg = startKg;
  if (!latest) return result;

  result.latestKg = latest.weightKg;
  result.latestDate = latest.diaryDate;
  if (targetKg !== undefined && startKg !== undefined) {
    if (latest.weightKg === targetKg) result.fraction = 1;
    else if (targetKg !== startKg) {
      const progress = (latest.weightKg - startKg) / (targetKg - startKg);
      result.fraction = Math.min(1, Math.max(0, progress));
    }
  }
  return result;
}
