import { WriteQueue } from '../database/connection';
import { localDiaryDate } from '../features/nutrition/calculations';
import {
  enumerateDateRange,
  shiftDiaryDate,
} from '../features/nutrition/diaryOperations';
import type { NativeHealthPlatformProviderId } from '../providers/healthIntegration';
import type { EntityRepository } from '../repositories/entities';
import { upsertPhoneSteps, readPhoneDay } from './phoneSteps';

export interface PhoneStepsBridge {
  getAvailability(): Promise<'available' | 'update' | 'unavailable'>;
  requestAccess(): Promise<boolean>;
  readSteps(
    startDate: string,
    endDate: string,
  ): Promise<{ diaryDate: string; steps: number }[]>;
  openSettings?(): Promise<void>;
}
export interface PhonePlatform {
  source: NativeHealthPlatformProviderId;
  expoGo: boolean;
  bridge: PhoneStepsBridge | null;
}

type SyncError = 'AUTH' | 'UPDATE' | 'UNAVAILABLE' | 'READ' | 'STORAGE';
interface PhoneStatus {
  // Enabled means the user chose to import. iOS does not reveal read grants.
  connected: boolean;
  busy: boolean;
  error?: SyncError;
  lastSyncAt?: string;
  day?: { date: string; steps?: number; excluded: boolean; missing: boolean };
}
export const PHONE_STEP_SYNC_WINDOW_DAYS = 30;
const interval = 15 * 60 * 1000;

export class PhoneStepSync {
  private snapshot: PhoneStatus = { connected: false, busy: false };
  private readonly listeners = new Set<() => void>();
  private readonly writes = new WriteQueue();
  private revision = 0;
  private generation = 0;
  private disposed = false;
  private lastAttempt = 0;

  constructor(
    private readonly repo: EntityRepository,
    readonly platform: PhonePlatform,
    private readonly isCurrent: () => boolean,
    private readonly now = () => new Date(),
  ) {}

  // Local to the device and the signed-in Cime account. No system permission
  // or cloud record by itself ever opts another account into a health import.
  private get setting() {
    return 'orbit.steps.' + this.platform.source + '.' + this.repo.ownerId;
  }
  get stepsRevision() {
    return this.revision;
  }
  getSnapshot = () => this.snapshot;
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => {
      this.listeners.delete(notify);
    };
  };
  private publish(state: PhoneStatus) {
    this.snapshot = state;
    this.listeners.forEach((notify) => notify());
  }
  nextSyncDelay() {
    const now = this.now();
    const elapsed = now.getTime() - this.lastAttempt;
    if (
      !this.lastAttempt ||
      elapsed < 0 ||
      localDiaryDate(now) !== localDiaryDate(new Date(this.lastAttempt))
    )
      return 0;
    return Math.max(0, interval - elapsed);
  }
  connect() {
    return this.run('connect');
  }
  sync(automatic = false) {
    return this.run(automatic ? 'auto' : 'manual');
  }
  async refreshToday() {
    const before = this.snapshot;
    if (!before.connected || before.busy || this.disposed || !this.isCurrent())
      return;
    const current = () =>
      !this.disposed && this.isCurrent() && this.snapshot === before;
    try {
      const date = localDiaryDate(this.now());
      const row = await readPhoneDay(this.repo, this.platform.source, date);
      if (current())
        this.publish({
          ...before,
          day: {
            date,
            steps: row?.deletedAt ? undefined : row?.steps,
            excluded: !!row?.deletedAt,
            missing: !row || (before.day?.date === date && before.day.missing),
          },
        });
    } catch {
      if (current()) this.publish({ ...before, error: 'STORAGE' });
    }
  }
  restoreToday(date: string) {
    return this.snapshot.day?.date === date && this.snapshot.day.excluded
      ? this.run('manual', date)
      : this.sync();
  }
  private async run(
    action: 'auto' | 'manual' | 'connect',
    restoreDate?: string,
  ) {
    const { bridge, source } = this.platform;
    if (!bridge || this.snapshot.busy || this.disposed || !this.isCurrent())
      return;
    if (action === 'auto' && this.nextSyncDelay() > 0) return;
    const generation = this.generation;
    const current = () =>
      !this.disposed && this.generation === generation && this.isCurrent();
    let failure: SyncError = 'STORAGE';
    this.publish({ ...this.snapshot, busy: true, error: undefined });
    try {
      if (action !== 'connect' && !this.snapshot.connected) {
        const enabled = await this.repo.db.first<{ value: string }>(
          'SELECT value FROM local_settings WHERE key=?',
          [this.setting],
        );
        if (!current()) return;
        if (!enabled || enabled.value !== '1') {
          this.publish({ connected: false, busy: false });
          return;
        }
        this.publish({ connected: true, busy: true });
      }
      this.lastAttempt = this.now().getTime();
      failure = 'READ';
      const availability = await bridge.getAvailability();
      if (!current()) return;
      if (availability !== 'available') {
        this.publish({
          ...this.snapshot,
          busy: false,
          error: availability === 'update' ? 'UPDATE' : 'UNAVAILABLE',
        });
        return;
      }
      if (action === 'connect') {
        const completed = await bridge.requestAccess();
        if (!current()) return;
        if (!completed) {
          this.publish({ ...this.snapshot, busy: false, error: 'AUTH' });
          return;
        }
      }
      const end = localDiaryDate(this.now());
      const start = shiftDiaryDate(end, -(PHONE_STEP_SYNC_WINDOW_DAYS - 1));
      const daily = await bridge.readSteps(start, end);
      if (!current()) return;
      const allowed = new Set(
        enumerateDateRange(start, end, PHONE_STEP_SYNC_WINDOW_DAYS),
      );
      if (
        !Array.isArray(daily) ||
        !daily.every((row) => allowed.delete(row.diaryDate))
      )
        throw new Error('INVALID_DATES');
      failure = 'STORAGE';
      await this.writes.run(async () => {
        if (!current()) return;
        const changes = await upsertPhoneSteps(this.repo, source, daily, {
          restoreDate: restoreDate === end ? restoreDate : undefined,
          beforeCommit: async (tx) => {
            // Keep the first import and this account's opt-in atomic.
            if (action === 'connect') {
              await tx.run(
                'INSERT OR REPLACE INTO local_settings(key,value) VALUES (?,?)',
                [this.setting, '1'],
              );
            }
            if (!current()) throw new Error('IMPORT_CANCELLED');
          },
        });
        if (changes.length || action !== 'auto') this.revision++;
        if (!current()) return;
        const row = await readPhoneDay(this.repo, source, end);
        if (!current()) return;
        this.publish({
          connected: true,
          busy: false,
          lastSyncAt: this.now().toISOString(),
          day: {
            date: end,
            steps: row?.deletedAt ? undefined : row?.steps,
            excluded: !!row?.deletedAt,
            missing: !daily.some((s) => s.diaryDate === end),
          },
        });
      });
    } catch (error) {
      if (!current()) return;
      const code =
        error && typeof error === 'object' && 'code' in error
          ? error.code
          : undefined;
      this.publish({
        ...this.snapshot,
        busy: false,
        error:
          code === 'ERR_STEPS_PERMISSION'
            ? 'AUTH'
            : code === 'ERR_STEPS_UNAVAILABLE'
              ? 'UNAVAILABLE'
              : failure,
      });
    } finally {
      if (
        !this.disposed &&
        this.generation === generation &&
        this.snapshot.busy
      )
        this.publish({ ...this.snapshot, busy: false });
    }
  }

  async disconnect() {
    const generation = ++this.generation;
    this.publish({ ...this.snapshot, busy: true });
    try {
      await this.writes.run(() =>
        this.repo.db.transaction((tx) =>
          tx.run('DELETE FROM local_settings WHERE key=?', [this.setting]),
        ),
      );
      this.lastAttempt = 0;
      if (!this.disposed && this.generation === generation)
        this.publish({ connected: false, busy: false });
    } catch {
      if (!this.disposed && this.generation === generation)
        this.publish({ ...this.snapshot, busy: false, error: 'STORAGE' });
    }
  }
  dispose() {
    this.disposed = true;
    this.generation++;
    this.listeners.clear();
    return this.writes.run(async () => {});
  }
}
