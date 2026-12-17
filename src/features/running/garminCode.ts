import type { RunPlan, RunTemplate } from './runPlan';

// Keep the occurrence identifier at the front even on watches that truncate names.
export function workoutCode(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash = Math.imul(hash ^ id.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0) % 36 ** 6;
}

export function garminWorkoutCode(
  item: Pick<RunPlan | RunTemplate, 'id'>,
): string {
  return workoutCode(item.id).toString(36).toUpperCase().padStart(6, '0');
}
