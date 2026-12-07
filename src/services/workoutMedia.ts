import type { EntityRepository } from '../repositories/entities';
import type { MediaFiles, MediaPicker } from '../features/media/model';
import { WriteQueue } from '../database/connection';
import { MediaService } from './media';
export class WorkoutMediaService extends MediaService<'workout'> {
  constructor(
    repo: EntityRepository,
    files: MediaFiles,
    picker: MediaPicker,
    queue = new WriteQueue(),
  ) {
    super('workout', repo, files, picker, queue);
  }
}
export class ExerciseMediaService extends MediaService<'exercise'> {
  constructor(
    repo: EntityRepository,
    files: MediaFiles,
    picker: MediaPicker,
    queue = new WriteQueue(),
  ) {
    super('exercise', repo, files, picker, queue);
  }
}
