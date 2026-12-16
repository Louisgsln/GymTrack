import { z } from 'zod';
import type { SqlConnection } from '../database/connection';
import { planSchema, type RunPlan } from '../features/running/runPlan';
import type { RunTrack } from '../features/running/runTrack';
import type { EntityRepository } from '../repositories/entities';
import type { ActivityEntry } from '../types/healthProgress';
import { DomainError } from '../utils/errors';

const watchSchema = z.object({
  avgHeartRate: z.number().positive().max(255).optional(),
  maxHeartRate: z.number().positive().max(255).optional(),
  avgCadence: z.number().positive().max(512).optional(),
  gain: z.number().nonnegative().optional(),
});

export type GarminMetrics = z.infer<typeof watchSchema>;
export type RunRecord = {
  track?: RunTrack;
  plan?: RunPlan;
  garmin?: GarminMetrics;
};

// Persist only what the recap needs. Drop acquisition timestamps, GPS accuracy
// and the live altitude filter. Allow a full day of one-second samples.
const pointSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  elapsedMs: z.number().nonnegative().max(86_400_000),
  meters: z.number().nonnegative().max(500_000),
  breakBefore: z.boolean().optional(),
});
const recordSchema = z.object({
  seconds: z.int().positive().max(86_400),
  track: z
    .object({
      points: z.array(pointSchema).min(2).max(100_000),
      meters: z.number().positive().max(500_000),
      gain: z.number().nonnegative().nullable(),
    })
    .optional(),
  garmin: watchSchema.optional(),
  plan: planSchema.optional(),
});

function key(entry: ActivityEntry) {
  return `run-track:${entry.ownerId}:${entry.id}`;
}

function seconds(entry: ActivityEntry) {
  return Math.round(entry.durationMinutes * 60);
}

function validated(value: unknown, entry: ActivityEntry) {
  const parsed = recordSchema.safeParse(value);
  if (!parsed.success) return null;
  const { track, seconds: duration } = parsed.data;
  if (
    entry.activityType !== 'RUNNING' ||
    entry.deletedAt ||
    seconds(entry) !== duration ||
    (parsed.data.garmin && entry.source !== 'GARMIN')
  )
    return null;
  if (!track) return parsed.data.garmin ? parsed.data : null;
  const last = track.points.at(-1)!;
  if (
    entry.distanceMeters !== track.meters ||
    track.points[0]!.meters !== 0 ||
    last.meters !== track.meters ||
    last.elapsedMs > (duration + 1) * 1000
  )
    return null;
  for (let i = 1; i < track.points.length; i++) {
    const point = track.points[i]!;
    const previous = track.points[i - 1]!;
    if (
      point.elapsedMs < previous.elapsedMs ||
      point.meters < previous.meters ||
      ((point.breakBefore || point.elapsedMs === previous.elapsedMs) &&
        point.meters !== previous.meters)
    )
      return null;
  }
  return parsed.data;
}

/** Use the activity's transaction, never the entity repository or sync queue. */
export async function saveRunRecord(
  tx: SqlConnection,
  entry: ActivityEntry,
  record: RunRecord,
) {
  const data = validated({ ...record, seconds: seconds(entry) }, entry);
  if (!data) throw new DomainError('INVALID_ACTIVITY');
  await tx.run('INSERT INTO local_settings(key, value) VALUES (?, ?)', [
    key(entry),
    JSON.stringify(data),
  ]);
}

export async function readRunRecord(
  repo: EntityRepository,
  entry: ActivityEntry,
): Promise<RunRecord | null> {
  if (
    entry.ownerId !== repo.ownerId ||
    entry.deletedAt ||
    entry.activityType !== 'RUNNING'
  )
    return null;
  const recordKey = key(entry);
  const row = await repo.db.first<{
    value: string;
    source: string | null;
    deleted_at: string | null;
  }>(
    `SELECT l.value, a.source, a.deleted_at
     FROM local_settings l
     LEFT JOIN activity_entries a ON a.id = ? AND a.owner_id = ?
     WHERE l.key = ?`,
    [entry.id, entry.ownerId, recordKey],
  );
  if (!row || !row.source || row.deleted_at) return null;
  const effectiveEntry =
    row.source === 'GARMIN'
      ? entry
      : { ...entry, source: row.source as ActivityEntry['source'] };
  try {
    const raw: unknown = JSON.parse(row.value);
    const data = validated(raw, effectiveEntry);
    if (!data) {
      // CR-14: v21 trigger omits source changes on activity_entries; clean up
      // stale Garmin records when the stored activity is no longer GARMIN.
      const parsed = recordSchema.safeParse(raw);
      if (parsed.success && parsed.data.garmin && row.source !== 'GARMIN') {
        try {
          await repo.db.transaction((tx) =>
            tx.run('DELETE FROM local_settings WHERE key = ?', [recordKey]),
          );
        } catch {
          // Best-effort cleanup; read still fails closed by returning null.
        }
      }
      return null;
    }
    return { track: data.track, plan: data.plan, garmin: data.garmin };
  } catch {
    // A corrupt local trace should not block access to the activity summary
    // or expose coordinates in a JSON parser error.
    return null;
  }
}
