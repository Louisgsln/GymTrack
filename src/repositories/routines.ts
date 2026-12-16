import type { SqlConnection } from '../database/connection';
import { EntityRepository } from './entities';
import { DomainError } from '../utils/errors';
import type { RoutineDetail } from '../features/routines/model';
import { type Entities, type EntityType, schemas } from '../types/entities';

export type RoutineSummary = {
  exerciseIds: string[];
  setCount: number;
  estimatedSeconds: number;
};

// Timed sets use the planned duration. These defaults only cover untimed sets.
const secondsPerRep = 3;
const secondsPerUnspecifiedSet = 40;
type SummaryRow = {
  routineId: string;
  exerciseId: string | null;
  groupId: string | null;
  setCount: number;
  workSeconds: number;
  restSeconds: number;
};

function summarize(rows: SummaryRow[]): RoutineSummary {
  const exerciseIds: string[] = [];
  const groupRounds = new Map<string, number>();
  let setCount = 0;
  let seconds = 0;
  let lastRest = 0;
  for (const row of rows) {
    if (row.exerciseId) exerciseIds.push(row.exerciseId);
    if (!row.setCount) continue;
    setCount += row.setCount;
    // Supersets rest once per round, even when members have unequal set counts.
    const previous = row.groupId ? (groupRounds.get(row.groupId) ?? 0) : 0;
    const rounds = Math.max(row.setCount, previous);
    if (row.groupId) groupRounds.set(row.groupId, rounds);
    seconds += row.workSeconds + (rounds - previous) * row.restSeconds;
    lastRest = row.restSeconds;
  }
  // The workout ends with the last set, before its recovery timer.
  return { exerciseIds, setCount, estimatedSeconds: seconds - lastRest };
}

export class RoutineRepository {
  constructor(readonly entities: EntityRepository) {}
  async live(id: string, tx: SqlConnection) {
    const routine = await this.entities.get('routines', id, tx);
    if (routine.deletedAt) throw new DomainError('NOT_FOUND');
    return routine;
  }
  async list(tx: SqlConnection = this.entities.db) {
    return (await this.entities.list('routines', tx))
      .filter((r) => !r.deletedAt)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  }
  async summaries(ids: string[]) {
    const summaries: Record<string, RoutineSummary> = {};
    if (!ids.length) return summaries;
    // Group by entry so repeated movements retain their individual positions.
    const rows = await this.entities.db.all<SummaryRow>(
      `SELECT r.id AS routineId, e.exercise_id AS exerciseId, COUNT(s.id) AS setCount,
              g.id AS groupId,
              COALESCE(json_extract(g.payload, '$.restSeconds'),
                       json_extract(e.payload, '$.restSeconds'), 0) AS restSeconds,
              SUM(CASE WHEN s.id IS NULL THEN 0 ELSE COALESCE(
                NULLIF(json_extract(s.payload, '$.durationSeconds'), 0),
                NULLIF(json_extract(s.payload, '$.reps'), 0) * ?, ?
              ) END) AS workSeconds
       FROM routines r
       LEFT JOIN routine_exercises e
         ON e.owner_id = r.owner_id AND e.routine_id = r.id
         AND json_extract(e.payload, '$.deletedAt') IS NULL
       LEFT JOIN superset_groups g
         ON g.id = e.superset_group_id AND g.routine_id = r.id AND g.owner_id = r.owner_id
         AND json_extract(g.payload, '$.deletedAt') IS NULL
       LEFT JOIN routine_sets s
         ON s.owner_id = e.owner_id AND s.routine_exercise_id = e.id
         AND json_extract(s.payload, '$.deletedAt') IS NULL
       WHERE r.owner_id = ? AND r.deleted_at IS NULL
         AND r.id IN (SELECT value FROM json_each(?))
       GROUP BY r.id, e.id
       ORDER BY r.id, json_extract(e.payload, '$.position'), e.id`,
      [
        secondsPerRep,
        secondsPerUnspecifiedSet,
        this.entities.ownerId,
        JSON.stringify(ids),
      ],
    );
    const byRoutine = new Map<string, SummaryRow[]>();
    for (const row of rows) {
      const entries = byRoutine.get(row.routineId);
      if (entries) entries.push(row);
      else byRoutine.set(row.routineId, [row]);
    }
    for (const [id, entries] of byRoutine) summaries[id] = summarize(entries);
    return summaries;
  }
  private async children<K extends EntityType>(
    kind: K,
    foreignKey: 'routine_id' | 'routine_exercise_id',
    id: string,
    tx: SqlConnection,
  ): Promise<Entities[K][]> {
    const rows = await tx.all<{ payload: string }>(
      `SELECT payload FROM ${kind} WHERE owner_id=? AND ${foreignKey}=? AND json_extract(payload,'$.deletedAt') IS NULL ORDER BY json_extract(payload,'$.position'),id`,
      [this.entities.ownerId, id],
    );
    return rows.map(
      (row) => schemas[kind].parse(JSON.parse(row.payload)) as Entities[K],
    );
  }
  exercises(id: string, tx: SqlConnection) {
    return this.children('routine_exercises', 'routine_id', id, tx);
  }
  sets(id: string, tx: SqlConnection) {
    return this.children('routine_sets', 'routine_exercise_id', id, tx);
  }
  async detail(
    id: string,
    tx: SqlConnection = this.entities.db,
  ): Promise<RoutineDetail> {
    const routine = await this.live(id, tx);
    const items = await this.exercises(id, tx);
    const exerciseMap = new Map<string, Entities['exercises']>();
    const uniqueExerciseIds = [
      ...new Set(items.map((item) => item.exerciseId)),
    ];
    for (let i = 0; i < uniqueExerciseIds.length; i += 200) {
      const chunk = uniqueExerciseIds.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await tx.all<{ payload: string }>(
        `SELECT payload FROM exercises WHERE owner_id = ? AND id IN (${placeholders})`,
        [this.entities.ownerId, ...chunk],
      );
      for (const row of rows) {
        const exercise = schemas.exercises.parse(JSON.parse(row.payload));
        exerciseMap.set(exercise.id, exercise);
      }
    }
    const setsByItem = new Map<string, Entities['routine_sets'][]>();
    const itemIds = items.map((item) => item.id);
    for (let i = 0; i < itemIds.length; i += 200) {
      const chunk = itemIds.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await tx.all<{ payload: string }>(
        `SELECT payload FROM routine_sets
         WHERE owner_id = ?
           AND routine_exercise_id IN (${placeholders})
           AND json_extract(payload, '$.deletedAt') IS NULL
         ORDER BY json_extract(payload, '$.position'), id`,
        [this.entities.ownerId, ...chunk],
      );
      for (const row of rows) {
        const set = schemas.routine_sets.parse(JSON.parse(row.payload));
        const bucket = setsByItem.get(set.routineExerciseId);
        if (bucket) bucket.push(set);
        else setsByItem.set(set.routineExerciseId, [set]);
      }
    }
    const exercises: RoutineDetail['exercises'] = items.map((item) => {
      const exercise = exerciseMap.get(item.exerciseId);
      if (!exercise) throw new DomainError('NOT_FOUND');
      return {
        item,
        exercise,
        sets: setsByItem.get(item.id) ?? [],
      };
    });
    const groupRows = await tx.all<{ payload: string }>(
      `SELECT payload FROM superset_groups
       WHERE owner_id = ? AND routine_id = ? AND json_extract(payload, '$.deletedAt') IS NULL
       ORDER BY rowid`,
      [this.entities.ownerId, id],
    );
    const groups = groupRows.map((row) =>
      schemas.superset_groups.parse(JSON.parse(row.payload)),
    );
    return { routine, exercises, groups };
  }
}
