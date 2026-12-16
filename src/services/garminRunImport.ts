import type { GarminRun } from '../features/running/garminActivity';
import type { RunPlan } from '../features/running/runPlan';
import { plansForDates, runEventId } from '../features/running/runPlan';
import type { EntityRepository } from '../repositories/entities';
import type { ActivityEntry } from '../types/healthProgress';
import { DomainError } from '../utils/errors';
import { logActivityTx } from './activity';
import { refreshDailyAggregateTx } from './dailyAggregates';
import { readSchedule } from './running';

// FIT records start times to the second. Use the same identity whether the
// file came from USB or Connect, including when a plan owns externalEventId.
export function isRecordedRun(
  entries: readonly ActivityEntry[],
  startedAt: string,
) {
  const start = Math.floor(Date.parse(startedAt) / 1000);
  return entries.some(
    (entry) =>
      !entry.deletedAt &&
      entry.activityType === 'RUNNING' &&
      entry.startedAt &&
      Math.floor(Date.parse(entry.startedAt) / 1000) === start,
  );
}

// A Connect summary has active duration but lacks the exact end time after pauses.
export type GarminImport = Omit<GarminRun, 'endedAt'> & { endedAt?: string };
export async function importGarminRun(
  repo: EntityRepository,
  run: GarminImport,
  options: { plan?: RunPlan; keepRoute: boolean; label: string },
) {
  const {
    startedAt,
    endedAt,
    seconds,
    meters,
    date,
    calories,
    avgHeartRate,
    maxHeartRate,
    avgCadence,
    gain,
  } = run;
  const start = Math.floor(Date.parse(startedAt) / 1000);
  if (!Number.isFinite(start) || !(meters > 0) || !Number.isInteger(seconds))
    throw new DomainError('INVALID_ACTIVITY');

  return repo.db.transaction(async (tx) => {
    const requested = options.plan;
    const plan =
      requested &&
      plansForDates(await readSchedule(repo, tx), [requested.date]).find(
        (p) => p.id === requested.id,
      );
    if (requested && !plan) throw new DomainError('CONFLICT');
    const eventId = plan ? runEventId(plan.id) : 'garmin:run:' + start;
    // Do both checks inside the write transaction, across all devices'
    // live records. A user can explicitly reimport after deleting a run.
    const exists = await tx.first<{ id: string }>(
      `SELECT id FROM activity_entries
       WHERE owner_id=? AND deleted_at IS NULL
       AND json_extract(payload,'$.activityType')='RUNNING'
       AND (external_event_id=? OR
         substr(json_extract(payload,'$.startedAt'),1,19)=?)
       LIMIT 1`,
      [repo.ownerId, eventId, startedAt.slice(0, 19)],
    );
    if (exists) return { status: 'duplicate' as const };
    const entry = await logActivityTx(tx, repo, {
      source: 'GARMIN',
      activityType: 'RUNNING',
      label: plan?.title ?? options.label,
      diaryDate: date,
      startedAt,
      endedAt,
      durationMinutes: seconds / 60,
      distanceMeters: meters,
      caloriesEstimated: calories,
      externalEventId: eventId,
      localRun: {
        plan,
        track: options.keepRoute ? run.track : undefined,
        garmin: { avgHeartRate, maxHeartRate, avgCadence, gain },
      },
    });
    await refreshDailyAggregateTx(tx, repo, date);
    return { status: 'imported' as const, entry };
  });
}
