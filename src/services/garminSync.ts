import { z } from 'zod';
import { WriteQueue } from '../database/connection';
import { localDiaryDate } from '../features/nutrition/calculations';
import { shiftDiaryDate } from '../features/nutrition/diaryOperations';
import {
  fetchGarminPersonalSteps,
  fetchGarminRunList,
  fetchGarminRunFile,
  GarminPersonalError,
} from '../providers/garminPersonal';
import type { SecureSessionStore } from '../providers/supabaseAuth';
import type { EntityRepository } from '../repositories/entities';
import { readGarminDay, upsertGarminSteps } from './garminSteps';

export const GARMIN_SYNC_INTERVAL = 15 * 60 * 1000;

const garminConnectionListeners = new Set<() => void>();
const connectedGarminOwners = new Set<string>();

function notifyGarminConnectionState(ownerId: string, connected: boolean) {
  const before = connectedGarminOwners.has(ownerId);
  if (connected) connectedGarminOwners.add(ownerId);
  else connectedGarminOwners.delete(ownerId);
  if (before !== connected) {
    garminConnectionListeners.forEach((listener) => listener());
  }
}

export function isGarminConnected(ownerId?: string): boolean {
  if (ownerId) return connectedGarminOwners.has(ownerId);
  return connectedGarminOwners.size > 0;
}

export function subscribeGarminConnection(listener: () => void): () => void {
  garminConnectionListeners.add(listener);
  return () => {
    garminConnectionListeners.delete(listener);
  };
}

// Garmin's personal API is for individual use only. Never offer a key entry
// form in the distributed application, which requires the business OAuth flow.
export function supportsPersonalGarmin() {
  if (typeof __DEV__ === 'undefined' || process.env.EXPO_OS === 'web')
    return false;
  if (__DEV__) return true;
  try {
    // Include in the initial bundle, even with the lazy, non-dev Expo Go tunnel.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expo = require('expo-constants') as typeof import('expo-constants');
    return expo.default.executionEnvironment === 'storeClient';
  } catch {
    return false;
  }
}

const linkSchema = z.object({
  key: z.string().min(1).max(8192),
  lastSyncAt: z.iso.datetime(),
  through: z.string(),
  empty: z.boolean(),
});

export interface GarminStatus {
  connected: boolean;
  busy: boolean;
  lastSyncAt?: string;
  empty?: boolean;
  today?: { date: string; steps?: number; excluded: boolean };
  error?: GarminPersonalError['code'] | 'STORAGE';
}

export class GarminSync {
  private snapshot: GarminStatus = { connected: false, busy: false };
  private readonly listeners = new Set<() => void>();
  private readonly writes = new WriteQueue();
  private generation = 0;
  private disposed = false;
  private lastAttempt = 0;
  private revision = 0;

  constructor(
    private readonly repo: EntityRepository,
    private readonly store: SecureSessionStore,
    private readonly isCurrent: () => boolean,
    private readonly read = fetchGarminPersonalSteps,
    private readonly now = () => new Date(),
  ) {}

  private get storageKey() {
    return 'orbit.garmin.personal.v1.' + this.repo.ownerId;
  }
  get stepsRevision() {
    return this.revision;
  }
  // Keep the remaining cooldown when returning from Garmin Connect.
  nextSyncDelay(now = this.now()) {
    const elapsed = now.getTime() - this.lastAttempt;
    if (
      !this.lastAttempt ||
      elapsed < 0 ||
      localDiaryDate(new Date(this.lastAttempt)) !== localDiaryDate(now)
    )
      return 0;
    return Math.max(0, GARMIN_SYNC_INTERVAL - elapsed);
  }
  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(status: GarminStatus) {
    this.snapshot = status;
    notifyGarminConnectionState(this.repo.ownerId, status.connected);
    this.listeners.forEach((listener) => listener());
  }

  connect(key: string) {
    return this.run(false, key.trim());
  }
  sync(automatic = false) {
    return this.run(automatic);
  }

  // Runs are read only on explicit request. Never pass the key to the UI
  // or allow a result to outlive a disconnected or switched account.
  private async withRunAccess<T>(read: (key: string) => Promise<T>) {
    const generation = this.generation;
    const check = () => {
      if (
        this.disposed ||
        !this.isCurrent() ||
        !this.snapshot.connected ||
        generation !== this.generation
      )
        throw new GarminPersonalError('AUTH');
    };
    check();
    let key: string;
    try {
      const encoded = await this.store.getItem(this.storageKey);
      key = linkSchema.parse(JSON.parse(encoded ?? 'null')).key;
    } catch {
      throw new GarminPersonalError('AUTH');
    }
    check();
    const result = await read(key);
    check();
    return result;
  }

  listRuns() {
    const end = localDiaryDate(this.now());
    return this.withRunAccess((key) =>
      fetchGarminRunList(key, shiftDiaryDate(end, -6), end),
    );
  }

  downloadRun(id: string) {
    return this.withRunAccess((key) => fetchGarminRunFile(key, id));
  }

  restoreToday(date: string) {
    if (
      this.snapshot.today?.excluded &&
      date === this.snapshot.today.date &&
      localDiaryDate(this.now()) === date
    )
      return this.run(false, undefined, date);
    return this.sync();
  }

  private async savedDay(date: string) {
    const row = await readGarminDay(this.repo, date);
    return {
      date,
      excluded: !!row?.deletedAt,
      steps: row?.deletedAt ? undefined : row?.steps,
    };
  }

  // The user can delete a reading in Activity between two synchronizations.
  async refreshToday() {
    const before = this.snapshot;
    if (this.disposed || !this.isCurrent() || !before.connected || before.busy)
      return;
    const current = () =>
      !this.disposed && this.isCurrent() && this.snapshot === before;
    try {
      const today = await this.savedDay(localDiaryDate(this.now()));
      if (current()) this.publish({ ...before, today });
    } catch {
      if (current()) this.publish({ ...before, error: 'STORAGE' });
    }
  }

  private async run(automatic: boolean, newKey?: string, restoreDate?: string) {
    if (this.disposed || !this.isCurrent() || this.snapshot.busy) return;
    if (automatic && this.snapshot.error === 'AUTH') return;
    const generation = this.generation;
    const current = () =>
      !this.disposed && this.isCurrent() && generation === this.generation;
    const now = this.now();
    const end = localDiaryDate(now);
    if (automatic && this.nextSyncDelay(now) > 0) return;
    this.publish({ ...this.snapshot, busy: true, error: undefined });
    try {
      let token = newKey;
      if (token === undefined) {
        const encoded = await this.store.getItem(this.storageKey);
        if (!current()) return;
        if (!encoded) {
          this.publish({ connected: false, busy: false });
          return;
        }
        const { key, lastSyncAt, through, empty } = linkSchema.parse(
          JSON.parse(encoded),
        );
        token = key;
        const age = now.getTime() - Date.parse(lastSyncAt);
        const skip =
          automatic &&
          end === through &&
          age >= 0 &&
          age < GARMIN_SYNC_INTERVAL;
        const today = skip ? await this.savedDay(end) : this.snapshot.today;
        if (!current()) return;
        if (skip) this.lastAttempt = Date.parse(lastSyncAt);
        this.publish({
          connected: true,
          lastSyncAt,
          empty,
          busy: !skip,
          today,
        });
        if (skip) return;
      }
      this.lastAttempt = now.getTime();
      const daily = await this.read(token, shiftDiaryDate(end, -6), end);
      if (!current()) return;
      await this.writes.run(async () => {
        if (!current()) return;
        const lastSyncAt = this.now().toISOString();
        const empty = !daily.some((day) => day.diaryDate === end);
        // A keychain failure after the SQLite commit must not hide these steps.
        const changes = await upsertGarminSteps(
          this.repo,
          daily,
          restoreDate ? { restoreDate } : undefined,
        );
        // An explicit refresh should also repair a dashboard that missed an
        // earlier import, without writing the same steps or queuing them again.
        if (changes.length || !automatic) this.revision++;
        if (!current()) return;
        const today = await this.savedDay(end);
        if (!current()) return;
        await this.store.setItem(
          this.storageKey,
          JSON.stringify({ key: token, through: end, lastSyncAt, empty }),
        );
        if (current())
          this.publish({
            connected: true,
            busy: false,
            lastSyncAt,
            empty,
            today,
          });
      });
    } catch (error) {
      if (!current()) return;
      const code =
        error instanceof GarminPersonalError ? error.code : 'STORAGE';
      this.publish({ ...this.snapshot, busy: false, error: code });
    } finally {
      if (
        !this.disposed &&
        this.generation === generation &&
        this.snapshot.busy
      ) {
        this.publish({ ...this.snapshot, busy: false });
      }
    }
  }

  async disconnect() {
    const generation = ++this.generation;
    this.publish({ ...this.snapshot, busy: true });
    try {
      await this.writes.run(() => this.store.deleteItem(this.storageKey));
      this.lastAttempt = 0;
      if (generation === this.generation)
        this.publish({ connected: false, busy: false });
    } catch {
      if (generation === this.generation)
        this.publish({ ...this.snapshot, busy: false, error: 'STORAGE' });
    }
  }

  dispose() {
    this.disposed = true;
    this.generation++;
    notifyGarminConnectionState(this.repo.ownerId, false);
    this.listeners.clear();
    return this.writes.run(async () => {});
  }
}
