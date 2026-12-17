import type { Workout } from '../../types/entities';
import type { WeeklyEntry } from './week';

export function strengthForDay(week: readonly WeeklyEntry[], day: number) {
  return week
    .filter((entry) => entry.weekdays.includes(day))
    .map(({ item, program, routine }) => ({
      day,
      entryId: item.id,
      routineId: routine.id,
      routineName: routine.name,
      programName: program.name,
    }));
}

/** A logged workout identifies its routine, not its occurrence in the program.
 * Match it only once when the same routine appears several times on one day. */
export function matchStrengthSessions(
  planned: ReturnType<typeof strengthForDay>,
  finished: readonly Workout[],
) {
  const scheduled = planned.map((entry) => ({ ...entry, done: false }));
  const extra: Workout[] = [];
  for (const workout of finished) {
    const match = scheduled.find(
      (entry) => !entry.done && entry.routineId === workout.routineId,
    );
    if (match) match.done = true;
    else extra.push(workout);
  }
  return { scheduled, extra };
}
