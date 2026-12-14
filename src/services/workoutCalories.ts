import type { SqlConnection } from '../database/connection';
import { DEFAULT_ESTIMATE_WEIGHT_KG } from '../features/health/activity';
import { localDay } from '../features/history/dates';
import type { EntityRepository } from '../repositories/entities';
import { getUserProfile } from './onboarding';

// 2024 Adult Compendium, resistance training (02054).
// https://pacompendium.com/conditioning-exercise/
const RESISTANCE_MET = 3.5;

export async function estimateWorkoutCalories(
  repo: EntityRepository,
  tx: SqlConnection,
  finishedAt: string,
  seconds: number,
) {
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  const measurement = await tx.first<{ weight_kg: number }>(
    `SELECT weight_kg FROM weight_entries
     WHERE owner_id = ? AND deleted_at IS NULL AND diary_date <= ?
       AND julianday(json_extract(payload, '$.loggedAt')) <= julianday(?)
     ORDER BY diary_date DESC, julianday(json_extract(payload, '$.loggedAt')) DESC, id DESC
     LIMIT 1`,
    [repo.ownerId, localDay(finishedAt), finishedAt],
  );
  const profile = measurement
    ? null
    : await getUserProfile(repo, repo.ownerId, tx);
  const weightKg =
    measurement?.weight_kg ?? profile?.weightKg ?? DEFAULT_ESTIMATE_WEIGHT_KG;
  const source = measurement
    ? 'measurement'
    : profile?.weightKg
      ? 'profile'
      : 'default';
  const kcal = Math.round((RESISTANCE_MET * weightKg * seconds) / 3600);
  // An implausibly long open timer must never block saving the workout.
  return kcal <= 100_000 ? ({ kcal, weightKg, source } as const) : null;
}
