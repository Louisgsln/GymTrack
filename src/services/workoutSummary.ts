import { z } from 'zod';
import type { SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { workoutSchema } from '../types/entities';
import { DomainError } from '../utils/errors';
import { sha256Hex } from '../utils/sha256';
import { workoutSummary } from '../features/training/summary';
import { buildPerformance } from '../features/training/performance';
import { localDay } from '../features/history/dates';
import { estimateWorkoutCalories } from './workoutCalories';
import { refreshFinishedAggregatesTx } from './trainingAggregates';

export const summaryMetadataSchema = workoutSchema
  .pick({
    title: true,
    notes: true,
    privacy: true,
    caloriesKcal: true,
    estimatedCaloriesKcal: true,
  })
  .strict()
  .refine(
    (value) =>
      value.caloriesKcal == null || value.estimatedCaloriesKcal == null,
  );
const reviewSchema = z
  .object({
    id: z.uuid(),
    workoutId: z.uuid(),
    finishedAt: z.iso.datetime(),
    snapshot: z.string().max(1_000_000),
  })
  .strict();
const submissionSchema = z
  .object({ review: reviewSchema, metadata: summaryMetadataSchema })
  .strict();
export type SummarySubmission = z.infer<typeof submissionSchema>;
export type WorkoutReview = Awaited<
  ReturnType<WorkoutSummaryService['review']>
>;

export class WorkoutSummaryService {
  constructor(private readonly repo: EntityRepository) {}
  private async context(id: string, tx: SqlConnection) {
    const workout = await this.repo.get('workouts', id, tx);
    if (workout.status !== 'ACTIVE') throw new DomainError('WORKOUT_CLOSED');
    const workouts = await this.repo.list('workouts', tx);
    const exercises = await this.repo.list('exercises', tx);
    const allWorkoutExercises = await this.repo.list('workout_exercises', tx);
    const workoutExercises = allWorkoutExercises.filter((e) => !e.deletedAt);
    const sets = await this.repo.list('workout_sets', tx);
    // Records depend on history too. Never silently save a review of older source data.
    // Keep the conflict token fixed-size, including for large training histories.
    const snapshot = sha256Hex(
      JSON.stringify(
        [workouts, exercises, allWorkoutExercises, sets].map((rows) =>
          rows.map((row) => [row.id, row.revision]),
        ),
      ),
    );
    return { workout, workouts, exercises, workoutExercises, sets, snapshot };
  }
  review(id: string) {
    return this.repo.db.transaction(async (tx) => {
      const data = await this.context(id, tx);
      const finishedAt = this.repo.runtime.now();
      if (finishedAt < data.workout.startedAt)
        throw new DomainError('CONFLICT');
      const summary = workoutSummary(
        data.workout,
        data.exercises,
        data.workoutExercises,
        data.sets,
        finishedAt,
      );
      return {
        review: reviewSchema.parse({
          id: this.repo.runtime.id(),
          workoutId: id,
          finishedAt,
          snapshot: data.snapshot,
        }),
        workout: data.workout,
        summary,
        calorieEstimate: summary.completedSets
          ? await estimateWorkoutCalories(
              this.repo,
              tx,
              finishedAt,
              summary.seconds,
            )
          : null,
        records:
          buildPerformance({
            ...data,
            sets: data.sets.filter(
              (s) => !s.completedAt || s.completedAt <= finishedAt,
            ),
          }).recordsByWorkoutId[id] ?? [],
        exercises: data.exercises,
      };
    });
  }
  finalize(input: SummarySubmission) {
    const submission = submissionSchema.parse(input);
    const serialized = JSON.stringify(submission);
    const fingerprint = 'sha256:' + sha256Hex(serialized);
    return this.repo.db.transaction(async (tx) => {
      const key = `workout-finalized:${this.repo.ownerId}:${submission.review.id}`;
      const receipt = await tx.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key=?',
        [key],
      );
      if (receipt) {
        // Previous releases persisted the complete submission, including notes.
        if (receipt.value !== fingerprint && receipt.value !== serialized)
          throw new DomainError('CONFLICT');
        return this.repo.get('workouts', submission.review.workoutId, tx);
      }
      const data = await this.context(submission.review.workoutId, tx);
      if (
        data.snapshot !== submission.review.snapshot ||
        submission.review.finishedAt < data.workout.startedAt ||
        submission.review.finishedAt > this.repo.runtime.now()
      )
        throw new DomainError('CONFLICT');
      const result = await this.repo.save(
        'workouts',
        {
          ...data.workout,
          ...submission.metadata,
          status: 'FINISHED',
          finishedAt: submission.review.finishedAt,
          restEndsAt: null,
        },
        tx,
      );
      await tx.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
        key,
        fingerprint,
      ]);
      await refreshFinishedAggregatesTx(
        tx,
        this.repo,
        [localDay(result.startedAt)],
        this.repo.runtime.now(),
      );
      return result;
    });
  }
}
