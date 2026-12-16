import { z } from 'zod';
import type { EntityRepository } from '../repositories/entities';
import type { SqlConnection } from '../database/connection';
import { workoutSchema } from '../types/entities';
import { DomainError } from '../utils/errors';

export const restPresets = [30, 45, 60, 90, 120, 150, 180, 300] as const;
const settingsSchema = z
  .object({
    version: z.literal(1),
    seconds: z.number().int().min(1).max(3600),
    notifications: z.boolean(),
  })
  .strict();
export const restSettingsKey = (owner: string) => `rest-timer:${owner}`;
async function readSavedRestSettings(
  repo: EntityRepository,
  tx: SqlConnection,
) {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key=?',
    [restSettingsKey(repo.ownerId)],
  );
  return row ? settingsSchema.parse(JSON.parse(row.value)) : null;
}
/** The manual timer's initial 90 seconds should not override exercise defaults. */
export async function readExerciseRestDefault(
  repo: EntityRepository,
  tx: SqlConnection = repo.db,
): Promise<number | null> {
  return (await readSavedRestSettings(repo, tx))?.seconds ?? null;
}
export async function readRestSettings(
  repo: EntityRepository,
  tx: SqlConnection = repo.db,
) {
  return (
    (await readSavedRestSettings(repo, tx)) ?? {
      version: 1 as const,
      seconds: 90,
      notifications: false,
    }
  );
}
const commandSchema = z
  .object({
    requestId: z.uuid(),
    workoutId: z.uuid(),
    action: z.discriminatedUnion('type', [
      z
        .object({
          type: z.literal('START'),
          seconds: z.number().int().min(1).max(3600),
          remember: z.boolean().optional(),
        })
        .strict(),
      z
        .object({
          type: z.literal('ADJUST'),
          seconds: z.union([z.literal(-15), z.literal(15)]),
        })
        .strict(),
      z.object({ type: z.literal('SKIP') }).strict(),
    ]),
  })
  .strict();
export type RestCommand = z.infer<typeof commandSchema>;
export class RestTimerService {
  constructor(private readonly repo: EntityRepository) {}
  settings() {
    return readRestSettings(this.repo, this.repo.db);
  }
  exerciseDefault(): Promise<number | null> {
    return readExerciseRestDefault(this.repo, this.repo.db);
  }
  notifications(enabled: boolean) {
    z.boolean().parse(enabled);
    return this.repo.db.transaction(async (tx) => {
      const settings = await readRestSettings(this.repo, tx);
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [
          restSettingsKey(this.repo.ownerId),
          JSON.stringify({ ...settings, notifications: enabled }),
        ],
      );
    });
  }
  command(input: RestCommand) {
    const request = commandSchema.parse(input);
    return this.repo.db.transaction(async (tx) => {
      const key = `rest-command:${this.repo.ownerId}:${request.requestId}`;
      const stored = await tx.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key=?',
        [key],
      );
      if (stored) {
        if (
          JSON.stringify(commandSchema.parse(JSON.parse(stored.value))) !==
          JSON.stringify(request)
        )
          throw new DomainError('CONFLICT');
        // A retry after a lost acknowledgement must read the latest deadline, not apply the delta again.
        return this.repo.get('workouts', request.workoutId, tx);
      }
      const workout = await this.repo.get('workouts', request.workoutId, tx);
      if (workout.status !== 'ACTIVE') throw new DomainError('WORKOUT_CLOSED');
      const now = Date.parse(this.repo.runtime.now());
      const { action } = request;
      let deadline: string | null = null;
      if (action.type === 'START') {
        deadline = new Date(now + action.seconds * 1000).toISOString();
        if (action.remember !== false) {
          const settings = await readRestSettings(this.repo, tx);
          await tx.run(
            'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
            [
              restSettingsKey(this.repo.ownerId),
              JSON.stringify({ ...settings, seconds: action.seconds }),
            ],
          );
        }
      } else if (action.type === 'ADJUST') {
        const end = Math.min(
          now + 3600000,
          Math.max(
            now,
            Date.parse(workout.restEndsAt ?? this.repo.runtime.now()),
          ) +
            action.seconds * 1000,
        );
        deadline = end > now ? new Date(end).toISOString() : null;
      }
      const saved = workoutSchema.parse({
        ...workout,
        restEndsAt: deadline,
      });
      if (workout.restEndsAt !== deadline) {
        await tx.run(
          'UPDATE workouts SET payload = ? WHERE id = ? AND owner_id = ?',
          [JSON.stringify(saved), saved.id, this.repo.ownerId],
        );
      }
      await tx.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
        key,
        JSON.stringify(request),
      ]);
      const prefix = `rest-command:${this.repo.ownerId}:%`;
      await tx.run(
        `DELETE FROM local_settings
         WHERE key LIKE ?
           AND (
             json_extract(value, '$.workoutId') != ?
             OR rowid NOT IN (
               SELECT rowid FROM local_settings
               WHERE key LIKE ?
               ORDER BY rowid DESC
               LIMIT 50
             )
           )`,
        [prefix, request.workoutId, prefix],
      );
      return saved;
    });
  }
}
