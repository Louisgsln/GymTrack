import type { SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { diaryEntrySchema, type DiaryEntry } from '../types/nutrition';

export function compareDiaryEntries(a: DiaryEntry, b: DiaryEntry) {
  return (
    a.loggedAt.localeCompare(b.loggedAt) ||
    a.createdAt.localeCompare(b.createdAt)
  );
}

export async function queryEntriesForDate(
  repo: EntityRepository,
  diaryDate: string,
  tx: SqlConnection,
): Promise<DiaryEntry[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM food_diary_entries WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => diaryEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt)
    .sort(compareDiaryEntries);
}
