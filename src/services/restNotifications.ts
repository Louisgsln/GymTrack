import type { EntityRepository } from '../repositories/entities';
import { schemas } from '../types/entities';
import { readRestSettings, RestTimerService } from './restTimer';
import { reportError } from '../utils/errors';

export const restNotificationPrefix = 'gymtrack-rest:';
export type RestNotification = {
  id: string;
  deadline: string;
  title: string;
  body: string;
};
export interface RestNotificationAdapter {
  permission(request: boolean): Promise<boolean>;
  scheduled(): Promise<string[]>;
  schedule(notification: RestNotification): Promise<void>;
  cancel(id: string): Promise<void>;
}
export type RestNotificationStatus =
  'off' | 'ready' | 'scheduled' | 'denied' | 'error';
export class RestNotifications {
  private running: Promise<void> | null = null;
  private dirty = false;
  private status: RestNotificationStatus = 'off';
  private readonly listeners = new Set<() => void>();
  constructor(
    private readonly repo: EntityRepository,
    private readonly adapter: RestNotificationAdapter,
    private readonly locale: () => 'fr' | 'en',
  ) {}
  getSnapshot = () => this.status;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(value: RestNotificationStatus) {
    if (value === this.status) return;
    this.status = value;
    for (const listener of this.listeners) listener();
  }
  async enable() {
    try {
      const allowed = await this.adapter.permission(true);
      await new RestTimerService(this.repo).notifications(true);
      if (!allowed) this.publish('denied');
      await this.reconcile();
    } catch (error) {
      this.publish('error');
      throw error;
    }
  }
  async disable() {
    await new RestTimerService(this.repo).notifications(false);
    return this.reconcile();
  }
  private async readActiveWorkout() {
    const row = await this.repo.db.first<{ payload: string }>(
      "SELECT payload FROM workouts WHERE owner_id = ? AND status = 'ACTIVE' LIMIT 1",
      [this.repo.ownerId],
    );
    if (!row) return null;
    return schemas.workouts.parse(JSON.parse(row.payload));
  }
  async shouldPresent(id: string) {
    try {
      if (!(await readRestSettings(this.repo, this.repo.db)).notifications)
        return false;
      const workout = await this.readActiveWorkout();
      return (
        !!workout?.restEndsAt &&
        id ===
          `${restNotificationPrefix}${this.repo.ownerId}:${workout.id}:${workout.restEndsAt}:${this.locale()}`
      );
    } catch {
      return false;
    }
  }
  reconcile() {
    this.dirty = true;
    this.running ??= this.drain();
    return this.running;
  }
  private async drain() {
    try {
      do {
        this.dirty = false;
        await this.reconcileOnce();
      } while (this.dirty);
    } finally {
      this.running = null;
    }
  }
  private async reconcileOnce() {
    try {
      const [settings, workout] = await Promise.all([
        readRestSettings(this.repo, this.repo.db),
        this.readActiveWorkout(),
      ]);
      const allowed =
        settings.notifications && (await this.adapter.permission(false));
      const deadline = workout?.restEndsAt;
      const lang = this.locale();
      const id =
        allowed &&
        deadline &&
        Date.parse(deadline) > Date.parse(this.repo.runtime.now())
          ? `${restNotificationPrefix}${this.repo.ownerId}:${workout.id}:${deadline}:${lang}`
          : null;
      const scheduled = await this.adapter.scheduled();
      for (const existing of scheduled)
        if (existing.startsWith(restNotificationPrefix) && existing !== id)
          await this.adapter.cancel(existing);
      if (id && deadline && !scheduled.includes(id)) {
        // Never turn an already expired deadline into a new immediate notification.
        if (Date.parse(deadline) <= Date.parse(this.repo.runtime.now())) {
          this.publish('ready');
          return;
        }
        await this.adapter.schedule({
          id,
          deadline,
          title: lang === 'fr' ? 'Repos terminé' : 'Rest complete',
          body:
            lang === 'fr'
              ? 'Votre prochaine série vous attend.'
              : 'Time for your next set.',
        });
      }
      this.publish(
        !settings.notifications
          ? 'off'
          : !allowed
            ? 'denied'
            : id
              ? 'scheduled'
              : 'ready',
      );
    } catch (error) {
      reportError('rest-notifications', error);
      this.publish('error');
    }
  }
}
