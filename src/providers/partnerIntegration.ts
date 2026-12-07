import { z } from 'zod';
import type { Database } from '../database/connection';
import { EntityRepository } from '../repositories/entities';
import {
  healthConnectionSchema,
  healthConnectionStatusSchema,
  healthIntegrationProviderSchema,
  healthIntegrationProviders,
  type HealthConnection,
  type HealthConnectionStatus,
  type HealthIntegrationProviderId,
} from '../types/ecosystemPlatform';
import type { ActivityType } from '../types/healthProgress';
import { DomainError } from '../utils/errors';

export const partnerIntegrationProviders = [
  'STRAVA',
  'GARMIN',
  'FITBIT',
  'SAMSUNG_HEALTH',
] as const;

export type PartnerIntegrationProviderId =
  (typeof partnerIntegrationProviders)[number];

export interface PartnerOAuthInitResult {
  status: 'OK' | 'CONFIG_REQUIRED' | 'UNAVAILABLE';
  authorizationUrl?: string;
  reason?: string;
}

export interface ExternalPartnerWorkout {
  externalEventId: string;
  diaryDate: string;
  activityType: ActivityType;
  label: string;
  durationMinutes: number;
  distanceMeters?: number;
  caloriesEstimated: number;
  startedAt?: string;
  endedAt?: string;
}

export interface PartnerWorkoutFetchResult {
  status: 'OK' | 'CONFIG_REQUIRED' | 'UNAVAILABLE' | 'ERROR';
  workouts: ExternalPartnerWorkout[];
  reason?: string;
}

/**
 * Workout-only summary payload published to external partners (§154).
 * Intentionally excludes all nutrition/food diary fields (`shareNutritionDefault: false`).
 */
export interface PartnerWorkoutPublishPayload {
  workoutId: string;
  title: string;
  startedAt: string;
  finishedAt: string;
  durationMinutes: number;
  caloriesKcal?: number;
}

export interface PartnerWorkoutPublishResult {
  status: 'OK' | 'CONFIG_REQUIRED' | 'UNAVAILABLE' | 'ERROR';
  externalActivityId?: string;
  reason?: string;
}

/**
 * Partner OAuth integration adapter contract for Strava, Garmin, Fitbit, Samsung Health (§153–§154).
 * - OAuth tokens MUST be held exclusively by a backend proxy — NEVER stored in client SQLite.
 * - Nutrition data is NEVER shared by default (`shareNutritionDefault: false`).
 */
export interface PartnerIntegrationAdapter {
  readonly provider: PartnerIntegrationProviderId;
  isConfigured(): boolean;
  beginOAuthConnect(scopes: readonly string[]): Promise<PartnerOAuthInitResult>;
  fetchPartnerWorkouts(sinceIso: string): Promise<PartnerWorkoutFetchResult>;
  publishWorkoutSummary?(
    workout: PartnerWorkoutPublishPayload,
  ): Promise<PartnerWorkoutPublishResult>;
}

const PARTNER_DISPLAY_NAMES: Record<PartnerIntegrationProviderId, string> = {
  STRAVA: 'Strava',
  GARMIN: 'Garmin',
  FITBIT: 'Fitbit',
  SAMSUNG_HEALTH: 'Samsung Health',
};

export const DEFAULT_PARTNER_SCOPES: Record<
  PartnerIntegrationProviderId,
  readonly string[]
> = {
  STRAVA: ['activity:read'],
  GARMIN: ['activities.read'],
  FITBIT: ['activity.read'],
  SAMSUNG_HEALTH: ['exercise.read', 'steps.read'],
};

/**
 * Honest unconfigured partner adapter returning `CONFIG_REQUIRED` whenever the backend OAuth proxy
 * is not configured (§153–§154). Zero fake OAuth flows, zero fake tokens, zero fake workouts.
 */
export class UnconfiguredPartnerIntegrationAdapter implements PartnerIntegrationAdapter {
  readonly provider: PartnerIntegrationProviderId;
  private readonly reason: string;

  constructor(provider: PartnerIntegrationProviderId, reason?: string) {
    this.provider = provider;
    const displayName = PARTNER_DISPLAY_NAMES[provider];
    this.reason =
      reason ??
      `${displayName} OAuth proxy is not configured. Configure server-side OAuth credentials to enable partner sync.`;
  }

  isConfigured(): boolean {
    return false;
  }

  async beginOAuthConnect(
    _scopes: readonly string[],
  ): Promise<PartnerOAuthInitResult> {
    return {
      status: 'CONFIG_REQUIRED',
      reason: this.reason,
    };
  }

  async fetchPartnerWorkouts(
    _sinceIso: string,
  ): Promise<PartnerWorkoutFetchResult> {
    return {
      status: 'CONFIG_REQUIRED',
      workouts: [],
      reason: this.reason,
    };
  }

  async publishWorkoutSummary(
    _workout: PartnerWorkoutPublishPayload,
  ): Promise<PartnerWorkoutPublishResult> {
    return {
      status: 'CONFIG_REQUIRED',
      reason: this.reason,
    };
  }
}

export const unconfiguredStravaAdapter =
  new UnconfiguredPartnerIntegrationAdapter('STRAVA');
export const unconfiguredGarminAdapter =
  new UnconfiguredPartnerIntegrationAdapter('GARMIN');
export const unconfiguredFitbitAdapter =
  new UnconfiguredPartnerIntegrationAdapter('FITBIT');
export const unconfiguredSamsungHealthAdapter =
  new UnconfiguredPartnerIntegrationAdapter('SAMSUNG_HEALTH');

export function createDefaultPartnerAdapters(): Record<
  PartnerIntegrationProviderId,
  PartnerIntegrationAdapter
> {
  return {
    STRAVA: unconfiguredStravaAdapter,
    GARMIN: unconfiguredGarminAdapter,
    FITBIT: unconfiguredFitbitAdapter,
    SAMSUNG_HEALTH: unconfiguredSamsungHealthAdapter,
  };
}

export interface ConnectIntegrationInput {
  provider: HealthIntegrationProviderId;
  scopes: readonly string[];
  externalAccountLabel?: string;
  status?: HealthConnectionStatus;
}

const scopeItemSchema = z.string().trim().min(1).max(120);
const accountLabelSchema = z.string().trim().min(1).max(160);

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function normalizeScopes(scopes: readonly string[]): string[] {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of scopes) {
    const parsed = scopeItemSchema.safeParse(raw);
    if (!parsed.success) {
      throw new DomainError('INTEGRATION_UNAVAILABLE');
    }
    if (!seen.has(parsed.data)) {
      seen.add(parsed.data);
      unique.push(parsed.data);
    }
  }
  if (unique.length > 50) {
    throw new DomainError('INTEGRATION_UNAVAILABLE');
  }
  return unique;
}

/**
 * Persist connection metadata for an external health/partner/wearable provider (§151–§156).
 * Security & privacy invariants:
 * - ALWAYS enforces `shareNutritionDefault: false` (nutrition is NEVER shared to Strava/partners).
 * - NEVER stores OAuth access/refresh tokens or secrets in SQLite `health_connections`
 *   (only explicit schema metadata fields are serialized).
 */
export async function connectIntegration(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: ConnectIntegrationInput,
): Promise<HealthConnection> {
  assertOwner(repo, ownerId);

  const parsedProvider = healthIntegrationProviderSchema.safeParse(
    input.provider,
  );
  if (!parsedProvider.success) {
    throw new DomainError('INTEGRATION_UNAVAILABLE');
  }

  const parsedStatus = healthConnectionStatusSchema.safeParse(
    input.status ?? 'CONNECTED',
  );
  if (!parsedStatus.success) {
    throw new DomainError('INTEGRATION_UNAVAILABLE');
  }

  const scopes = normalizeScopes(input.scopes);

  let externalAccountLabel: string | undefined;
  if (input.externalAccountLabel !== undefined) {
    const trimmed = input.externalAccountLabel.trim();
    if (trimmed.length > 0) {
      const parsedLabel = accountLabelSchema.safeParse(trimmed);
      if (!parsedLabel.success) {
        throw new DomainError('INTEGRATION_UNAVAILABLE');
      }
      externalAccountLabel = parsedLabel.data;
    }
  }

  return db.transaction(async (tx) => {
    const existingList = await repo.list('health_connections', tx);
    const existing = existingList.find(
      (row) => !row.deletedAt && row.provider === parsedProvider.data,
    );

    const base = existing
      ? {
          id: existing.id,
          ownerId: existing.ownerId,
          revision: existing.revision,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        }
      : repo.base();

    // Explicitly construct ONLY whitelisted metadata fields:
    // - shareNutritionDefault is hardcoded to literal `false`
    // - zero OAuth access/refresh tokens can ever be serialized into SQLite
    const candidate: HealthConnection = {
      ...base,
      provider: parsedProvider.data,
      status: parsedStatus.data,
      scopes,
      shareNutritionDefault: false,
      lastSyncedAt: existing?.lastSyncedAt ?? null,
      ...(externalAccountLabel !== undefined ? { externalAccountLabel } : {}),
      deletedAt: null,
    };

    const validated = healthConnectionSchema.parse(candidate);
    return repo.save('health_connections', validated, tx);
  });
}

/**
 * Disconnect an integration for `(ownerId, provider)` by setting status to `'DISCONNECTED'`
 * and clearing active scopes & external account label while preserving `shareNutritionDefault: false`.
 * Returns `null` if no active connection row exists for that provider.
 */
export async function disconnectIntegration(
  repo: EntityRepository,
  ownerId: string,
  provider: HealthIntegrationProviderId,
): Promise<HealthConnection | null> {
  assertOwner(repo, ownerId);

  const parsedProvider = healthIntegrationProviderSchema.safeParse(provider);
  if (!parsedProvider.success) {
    throw new DomainError('INTEGRATION_UNAVAILABLE');
  }

  return repo.db.transaction(async (tx) => {
    const existingList = await repo.list('health_connections', tx);
    const existing = existingList.find(
      (row) => !row.deletedAt && row.provider === parsedProvider.data,
    );
    if (!existing) {
      return null;
    }

    const candidate: HealthConnection = {
      id: existing.id,
      ownerId: existing.ownerId,
      revision: existing.revision,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt,
      provider: existing.provider,
      status: 'DISCONNECTED',
      scopes: [],
      shareNutritionDefault: false,
      lastSyncedAt: existing.lastSyncedAt ?? null,
      deletedAt: null,
    };

    const validated = healthConnectionSchema.parse(candidate);
    return repo.save('health_connections', validated, tx);
  });
}

/** List all live `health_connections` metadata records for `ownerId` in deterministic provider order. */
export async function listHealthConnections(
  repo: EntityRepository,
  ownerId: string,
): Promise<HealthConnection[]> {
  assertOwner(repo, ownerId);
  const all = await repo.list('health_connections');
  return all
    .filter((row) => !row.deletedAt)
    .sort(
      (a, b) =>
        healthIntegrationProviders.indexOf(a.provider) -
          healthIntegrationProviders.indexOf(b.provider) ||
        a.id.localeCompare(b.id),
    );
}

/** Fetch a single active `health_connections` metadata record for `(ownerId, provider)`. */
export async function getHealthConnection(
  repo: EntityRepository,
  ownerId: string,
  provider: HealthIntegrationProviderId,
): Promise<HealthConnection | null> {
  assertOwner(repo, ownerId);
  const parsedProvider = healthIntegrationProviderSchema.safeParse(provider);
  if (!parsedProvider.success) {
    throw new DomainError('INTEGRATION_UNAVAILABLE');
  }
  const all = await listHealthConnections(repo, ownerId);
  return all.find((row) => row.provider === parsedProvider.data) ?? null;
}
