import type { Database, SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { userProfileSchema, type UserProfile } from '../types/authSync';
import { DomainError } from '../utils/errors';
import {
  isOnboardingStepIndex,
  normalizeProfilePatch,
  validateOnboardingStep,
  validateProfilePatch,
  type OnboardingProfileField,
  type OnboardingProfilePatch,
  type OnboardingStepIndex,
} from '../features/onboarding/model';

export interface SaveOnboardingStepInput {
  step: OnboardingStepIndex | number;
  patch: OnboardingProfilePatch;
}

const PATCHABLE_FIELDS: readonly OnboardingProfileField[] = [
  'displayName',
  'username',
  'avatarUrl',
  'bio',
  'accountVisibility',
  'locale',
  'weightUnit',
  'distanceUnit',
  'measurementUnit',
  'birthDate',
  'biologicalSex',
  'heightCm',
  'weightKg',
  'targetWeightKg',
  'fitnessGoal',
  'trainingInterest',
  'activityLevel',
  'liftingExperience',
  'weeklySessions',
  'availableEquipment',
  'dietaryPreferences',
  'allergens',
];

function assertOwnerMatchesRepo(repo: EntityRepository, ownerId: string): void {
  if (ownerId !== repo.ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function applyProfilePatch(
  base: UserProfile,
  patch: OnboardingProfilePatch,
): { next: UserProfile; changed: boolean } {
  const next: Record<string, unknown> = { ...base };
  let changed = false;

  for (const field of PATCHABLE_FIELDS) {
    if (!(field in patch)) continue;
    const incoming = patch[field];
    if (incoming === undefined) continue;

    const current = next[field];
    if (incoming === null) {
      if (current !== undefined) {
        delete next[field];
        changed = true;
      }
      continue;
    }

    const same =
      Array.isArray(incoming) && Array.isArray(current)
        ? incoming.length === current.length &&
          incoming.every((value, index) => value === current[index])
        : current === incoming;

    if (!same) {
      next[field] = Array.isArray(incoming) ? [...incoming] : incoming;
      changed = true;
    }
  }

  return { next: next as UserProfile, changed };
}

function createInitialProfile(repo: EntityRepository): UserProfile {
  return {
    ...repo.base(),
    onboardingCompleted: false,
    onboardingStep: 0,
    completedAt: null,
    deletedAt: null,
  };
}

function parseProfileOrThrow(candidate: unknown): UserProfile {
  const parsed = userProfileSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new DomainError('INVALID_PROFILE');
  }
  return parsed.data;
}

/**
 * Retrieve the active (non-deleted) profile for `ownerId`, or `null` if none exists
 * or `ownerId` does not match `repo.ownerId`.
 */
export async function getUserProfile(
  repo: EntityRepository,
  ownerId: string,
  tx: SqlConnection = repo.db,
): Promise<UserProfile | null> {
  if (ownerId !== repo.ownerId) {
    return null;
  }

  const row = await tx.first<{ payload: string }>(
    `SELECT payload FROM user_profiles WHERE owner_id = ? AND deleted_at IS NULL LIMIT 1`,
    [ownerId],
  );
  if (!row) return null;

  return userProfileSchema.parse(JSON.parse(row.payload));
}

/**
 * Atomically create or update the owner's active profile for a progressive onboarding step (§11).
 * Validates the step & full schema, advances `onboardingStep = Math.max(existing.onboardingStep, step)`,
 * and enqueues an outbox operation via `EntityRepository.save`.
 */
export async function saveOnboardingStep(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SaveOnboardingStepInput,
): Promise<UserProfile> {
  assertOwnerMatchesRepo(repo, ownerId);

  if (!isOnboardingStepIndex(input.step)) {
    throw new DomainError('INVALID_PROFILE');
  }

  const nowDate = repo.runtime.now();
  const normalizedPatch = normalizeProfilePatch(input.patch);

  validateOnboardingStep(input.step, normalizedPatch, {
    nowDate,
    throwOnError: true,
  });
  validateProfilePatch(normalizedPatch, {
    nowDate,
    throwOnError: true,
  });

  return db.transaction(async (tx) => {
    const existing = await getUserProfile(repo, ownerId, tx);
    const base = existing ?? createInitialProfile(repo);
    const { next } = applyProfilePatch(base, normalizedPatch);

    const candidate: UserProfile = {
      ...next,
      onboardingStep: existing
        ? Math.max(existing.onboardingStep, input.step)
        : input.step,
      onboardingCompleted: existing ? existing.onboardingCompleted : false,
      completedAt: existing ? (existing.completedAt ?? null) : null,
      deletedAt: null,
    };

    const validated = parseProfileOrThrow(candidate);
    return repo.save('user_profiles', validated, tx);
  });
}

/**
 * Mark onboarding complete (`onboardingCompleted: true`, `onboardingStep: 6`, `completedAt: now`)
 * idempotently, optionally applying a final patch atomically.
 */
export async function completeOnboarding(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  finalPatch?: OnboardingProfilePatch,
): Promise<UserProfile> {
  assertOwnerMatchesRepo(repo, ownerId);

  const nowDate = repo.runtime.now();
  const normalizedPatch = finalPatch
    ? normalizeProfilePatch(finalPatch)
    : undefined;

  if (normalizedPatch) {
    validateProfilePatch(normalizedPatch, {
      nowDate,
      throwOnError: true,
    });
  }

  return db.transaction(async (tx) => {
    const existing = await getUserProfile(repo, ownerId, tx);
    const base = existing ?? createInitialProfile(repo);
    const { next, changed } = normalizedPatch
      ? applyProfilePatch(base, normalizedPatch)
      : { next: base, changed: false };

    if (
      existing &&
      existing.onboardingCompleted &&
      existing.onboardingStep === 6 &&
      existing.completedAt !== null &&
      existing.completedAt !== undefined &&
      !changed
    ) {
      return existing;
    }

    const candidate: UserProfile = {
      ...next,
      onboardingCompleted: true,
      onboardingStep: 6,
      completedAt: existing?.completedAt ?? repo.runtime.now(),
      deletedAt: null,
    };

    const validated = parseProfileOrThrow(candidate);
    return repo.save('user_profiles', validated, tx);
  });
}

/**
 * Skip onboarding immediately without requiring optional body/dietary metrics.
 * Idempotent when already marked completed.
 */
export async function skipOnboarding(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
): Promise<UserProfile> {
  assertOwnerMatchesRepo(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getUserProfile(repo, ownerId, tx);
    if (existing && existing.onboardingCompleted) {
      return existing;
    }

    const base = existing ?? createInitialProfile(repo);
    const candidate: UserProfile = {
      ...base,
      onboardingCompleted: true,
      onboardingStep: existing ? existing.onboardingStep : 0,
      completedAt: existing?.completedAt ?? repo.runtime.now(),
      deletedAt: null,
    };

    const validated = parseProfileOrThrow(candidate);
    return repo.save('user_profiles', validated, tx);
  });
}

/**
 * Post-onboarding profile editor: validates the patch and atomically updates (or creates)
 * the owner's single active `user_profiles` entity, enqueuing an outbox upsert.
 */
export async function updateUserProfile(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  patch: OnboardingProfilePatch,
): Promise<UserProfile> {
  assertOwnerMatchesRepo(repo, ownerId);

  const nowDate = repo.runtime.now();
  const normalizedPatch = normalizeProfilePatch(patch);
  validateProfilePatch(normalizedPatch, {
    nowDate,
    throwOnError: true,
  });

  return db.transaction(async (tx) => {
    const existing = await getUserProfile(repo, ownerId, tx);
    const base = existing ?? createInitialProfile(repo);
    const { next } = applyProfilePatch(base, normalizedPatch);

    const validated = parseProfileOrThrow({
      ...next,
      deletedAt: null,
    });
    return repo.save('user_profiles', validated, tx);
  });
}
