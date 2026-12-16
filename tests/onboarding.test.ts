import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ALLERGEN_PRESETS,
  buildEnergyGoalPreviewFromProfile,
  CANONICAL_EQUIPMENT_KEYS,
  computeAgeYears,
  DIETARY_PREFERENCE_PRESETS,
  ONBOARDING_STEPS,
  resumeFirstRunStep,
  validateOnboardingStep,
} from '../src/features/onboarding/model';
import { equipment } from '../src/features/training/taxonomy';
import { EntityRepository } from '../src/repositories/entities';
import {
  completeOnboarding,
  getUserProfile,
  saveOnboardingStep,
  skipOnboarding,
  updateUserProfile,
} from '../src/services/onboarding';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

const cleanupPaths: string[] = [];

afterEach(() => {
  while (cleanupPaths.length > 0) {
    const dir = cleanupPaths.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Onboarding model & Mifflin-St Jeor energy preview (§11)', () => {
  it('defines 6 ordered steps and uses canonical equipment keys from taxonomy', () => {
    expect(ONBOARDING_STEPS.map((s) => `${s.index}:${s.id}`)).toEqual([
      '0:IDENTITY',
      '1:BODY_METRICS',
      '2:GOALS_ACTIVITY',
      '3:TRAINING_PROFILE',
      '4:DIETARY_ALLERGENS',
      '5:REVIEW',
    ]);
    expect(CANONICAL_EQUIPMENT_KEYS).toEqual(equipment.map((e) => e.id));
    expect(DIETARY_PREFERENCE_PRESETS).toContain('vegetarian');
    expect(DIETARY_PREFERENCE_PRESETS).toContain('high_protein');
    expect(ALLERGEN_PRESETS).toContain('peanuts');
    expect(ALLERGEN_PRESETS).toContain('sesame');
  });

  it('computes age accurately across birthday boundaries and rejects invalid dates', () => {
    expect(computeAgeYears('1996-09-05', '2026-09-05')).toBe(30);
    expect(computeAgeYears('1996-09-06', '2026-09-05')).toBe(29);
    expect(computeAgeYears('2026-02-30', '2026-09-05')).toBeNull();
    expect(computeAgeYears('2027-01-01', '2026-09-05')).toBeNull();
    expect(computeAgeYears('not-a-date', '2026-09-05')).toBeNull();
  });

  it('builds transparent Mifflin-St Jeor preview with isMedicalAdvice: false', () => {
    const preview = buildEnergyGoalPreviewFromProfile(
      {
        birthDate: '1996-01-01',
        biologicalSex: 'MALE',
        heightCm: 180,
        weightKg: 80,
        activityLevel: 'MODERATE',
        fitnessGoal: 'FAT_LOSS',
      },
      '2026-09-05',
    );

    expect(preview).not.toBeNull();
    // BMR = 10*80 + 6.25*180 - 5*30 + 5 = 800 + 1125 - 150 + 5 = 1780
    expect(preview!.bmr).toBe(1780);
    // TDEE = 1780 * 1.55 = 2759
    expect(preview!.tdee).toBe(2759);
    // FAT_LOSS -> CUT (default 0.5 kg/wk = -550 kcal/day) => 2209
    expect(preview!.goalType).toBe('CUT');
    expect(preview!.dailyAdjustmentKcal).toBe(-550);
    expect(preview!.recommendedCalories).toBe(2209);
    expect(preview!.formula).toBe('MIFFLIN_ST_JEOR');
    expect(preview!.isMedicalAdvice).toBe(false);
    expect(preview!.disclaimerKey).toBe('nutritionGoals.disclaimerNonMedical');
  });

  it('maps MUSCLE_GAIN to BULK, optional biologicalSex to UNSPECIFIED, and returns null when metrics skipped', () => {
    const bulkPreview = buildEnergyGoalPreviewFromProfile(
      {
        birthDate: '1996-01-01',
        heightCm: 170,
        weightKg: 70,
        activityLevel: 'ACTIVE',
        fitnessGoal: 'MUSCLE_GAIN',
      },
      '2026-09-05',
    );
    expect(bulkPreview).not.toBeNull();
    // BMR = 700 + 1062.5 - 150 - 78 = 1534.5
    expect(bulkPreview!.bmr).toBe(1534.5);
    expect(bulkPreview!.biologicalSex).toBe('UNSPECIFIED');
    expect(bulkPreview!.goalType).toBe('BULK');
    expect(bulkPreview!.dailyAdjustmentKcal).toBe(275);
    expect(bulkPreview!.isMedicalAdvice).toBe(false);

    // Skipped body metrics -> null (zero fabricated estimates)
    expect(
      buildEnergyGoalPreviewFromProfile(
        { displayName: 'Minimal User', fitnessGoal: 'MAINTENANCE' },
        '2026-09-05',
      ),
    ).toBeNull();
    expect(
      buildEnergyGoalPreviewFromProfile(
        { birthDate: '1996-01-01', heightCm: 170 },
        '2026-09-05',
      ),
    ).toBeNull();
    expect(
      buildEnergyGoalPreviewFromProfile(
        { birthDate: '1996-01-01', heightCm: 170, weightKg: 15 },
        '2026-09-05',
      ),
    ).toBeNull();
  });

  it('validates steps cleanly and throws INVALID_PROFILE when throwOnError is set', () => {
    expect(validateOnboardingStep(0, {}).valid).toBe(true);
    const badStep0 = validateOnboardingStep(0, { username: 'Bad User!' });
    expect(badStep0.valid).toBe(false);
    expect(badStep0.errors.username).toBe('INVALID_USERNAME');

    expect(() =>
      validateOnboardingStep(
        1,
        { heightCm: 40, weightKg: 600 },
        { throwOnError: true },
      ),
    ).toThrow(DomainError);

    expect(() => validateOnboardingStep(99, {})).toThrow(DomainError);
  });

  it('resumes runners after their saved frequency and still requires lifting experience for other sports', () => {
    const answers = {
      displayName: 'Max',
      onboardingStep: 3,
      fitnessGoal: 'ENDURANCE',
      activityLevel: 'MODERATE',
      weeklySessions: 2,
    } as const;
    expect(
      resumeFirstRunStep({ ...answers, trainingInterest: 'running' }),
    ).toBe(4);
    expect(
      resumeFirstRunStep({ ...answers, trainingInterest: 'strength' }),
    ).toBe(3);
    expect(resumeFirstRunStep({ ...answers, trainingInterest: 'both' })).toBe(
      3,
    );
    expect(resumeFirstRunStep(answers)).toBe(3);
  });
});

describe('Onboarding SQLite v12 service (§11)', () => {
  it('saves steps progressively, never regresses onboardingStep, writes outbox, and resumes across on-disk close/reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-onboarding-'));
    cleanupPaths.push(dir);
    const dbPath = join(dir, 'onboarding.db');
    const ownerId = randomUUID();

    // Session 1: steps 0 -> 1 -> 2, plus revisiting step 0
    const s1 = await setup(dbPath, ownerId);
    try {
      expect(await getUserProfile(s1.repo, ownerId)).toBeNull();

      const after0 = await saveOnboardingStep(s1.db, s1.repo, ownerId, {
        step: 0,
        patch: {
          displayName: '  Alex Runner  ',
          username: 'alex_runner',
          locale: 'en',
          weightUnit: 'kg',
          distanceUnit: 'km',
          measurementUnit: 'cm',
        },
      });
      expect(after0.displayName).toBe('Alex Runner');
      expect(after0.username).toBe('alex_runner');
      expect(after0.onboardingStep).toBe(0);
      expect(after0.onboardingCompleted).toBe(false);
      expect(after0.revision).toBe(1);

      s1.clock.value = '2026-09-05T12:05:00.000Z';
      const after1 = await saveOnboardingStep(s1.db, s1.repo, ownerId, {
        step: 1,
        patch: {
          birthDate: '1994-03-10',
          biologicalSex: 'FEMALE',
          heightCm: 168,
          weightKg: 62,
          targetWeightKg: 60,
        },
      });
      expect(after1.id).toBe(after0.id);
      expect(after1.onboardingStep).toBe(1);
      expect(after1.revision).toBe(2);
      expect(after1.heightCm).toBe(168);

      s1.clock.value = '2026-09-05T12:10:00.000Z';
      const after2 = await saveOnboardingStep(s1.db, s1.repo, ownerId, {
        step: 2,
        patch: {
          fitnessGoal: 'RECOMPOSITION',
          activityLevel: 'ACTIVE',
        },
      });
      // Subsequent offline edits coalesce into the untouched PENDING op (P1-23)
      expect(after2.onboardingStep).toBe(2);
      expect(after2.revision).toBe(2);

      // Revisiting step 0 preserves max onboardingStep (2)
      s1.clock.value = '2026-09-05T12:12:00.000Z';
      const revisited = await saveOnboardingStep(s1.db, s1.repo, ownerId, {
        step: 0,
        patch: { displayName: 'Alex R.' },
      });
      expect(revisited.displayName).toBe('Alex R.');
      expect(revisited.onboardingStep).toBe(2);
      expect(revisited.revision).toBe(2);
    } finally {
      s1.close();
    }

    // Session 2: reopen from disk and resume steps 3 -> 4 -> complete
    const s2 = await setup(dbPath, ownerId);
    try {
      const resumed = await getUserProfile(s2.repo, ownerId);
      expect(resumed).not.toBeNull();
      expect(resumed!.displayName).toBe('Alex R.');
      expect(resumed!.username).toBe('alex_runner');
      expect(resumed!.onboardingStep).toBe(2);
      expect(resumed!.onboardingCompleted).toBe(false);
      expect(resumed!.revision).toBe(2);

      s2.clock.value = '2026-09-05T12:20:00.000Z';
      const after3 = await saveOnboardingStep(s2.db, s2.repo, ownerId, {
        step: 3,
        patch: {
          liftingExperience: 'INTERMEDIATE',
          weeklySessions: 4,
          availableEquipment: ['barbell', 'dumbbell', 'cable'],
        },
      });
      expect(after3.onboardingStep).toBe(3);
      expect(after3.availableEquipment).toEqual([
        'barbell',
        'dumbbell',
        'cable',
      ]);

      s2.clock.value = '2026-09-05T12:25:00.000Z';
      const after4 = await saveOnboardingStep(s2.db, s2.repo, ownerId, {
        step: 4,
        patch: {
          dietaryPreferences: ['high_protein', 'dairy_free'],
          allergens: ['peanuts', 'milk'],
        },
      });
      expect(after4.onboardingStep).toBe(4);
      expect(after4.dietaryPreferences).toEqual(['high_protein', 'dairy_free']);
      expect(after4.allergens).toEqual(['peanuts', 'milk']);

      s2.clock.value = '2026-09-05T12:30:00.000Z';
      const completed = await completeOnboarding(s2.db, s2.repo, ownerId);
      expect(completed.onboardingCompleted).toBe(true);
      expect(completed.onboardingStep).toBe(6);
      expect(completed.completedAt).toBe('2026-09-05T12:30:00.000Z');
      expect(completed.revision).toBe(2);

      // Idempotent second call: no extra revision or outbox op
      s2.clock.value = '2026-09-05T12:35:00.000Z';
      const completedAgain = await completeOnboarding(s2.db, s2.repo, ownerId);
      expect(completedAgain).toEqual(completed);

      // Verify coalesced outbox entries (create base_revision=0 + coalesced edit base_revision=1)
      const outbox = await s2.db.all<{
        entity_type: string;
        entity_id: string;
        owner_id: string;
        operation: string;
        base_revision: number;
        payload: string;
      }>(
        `SELECT entity_type, entity_id, owner_id, operation, base_revision, payload
         FROM sync_queue WHERE entity_type = 'user_profiles' ORDER BY rowid`,
      );
      expect(outbox).toHaveLength(2);
      expect(outbox.every((op) => op.owner_id === ownerId)).toBe(true);
      expect(outbox.every((op) => op.entity_id === completed.id)).toBe(true);
      expect(outbox.every((op) => op.operation === 'UPSERT')).toBe(true);
      expect(outbox.map((op) => op.base_revision)).toEqual([0, 1]);
      expect(JSON.parse(outbox[1]!.payload)).toMatchObject({
        onboardingCompleted: true,
        onboardingStep: 6,
        completedAt: '2026-09-05T12:30:00.000Z',
      });

      // Energy preview from persisted profile
      const preview = buildEnergyGoalPreviewFromProfile(
        completed,
        '2026-09-05',
      );
      expect(preview).not.toBeNull();
      expect(preview!.isMedicalAdvice).toBe(false);
    } finally {
      s2.close();
    }
  });

  it('supports skipping optional fields and immediate skipOnboarding idempotently', async () => {
    const s = await setup();
    try {
      // Save empty step 1 (all body metrics skipped)
      const step1 = await saveOnboardingStep(s.db, s.repo, s.ownerId, {
        step: 1,
        patch: {},
      });
      expect(step1.onboardingStep).toBe(1);
      expect(step1.onboardingCompleted).toBe(false);
      expect(step1.heightCm).toBeUndefined();
      expect(step1.weightKg).toBeUndefined();

      const skipped = await skipOnboarding(s.db, s.repo, s.ownerId);
      expect(skipped.onboardingCompleted).toBe(true);
      expect(skipped.onboardingStep).toBe(1);
      expect(skipped.completedAt).toBe(s.clock.value);
      expect(
        buildEnergyGoalPreviewFromProfile(skipped, s.clock.value),
      ).toBeNull();

      // Repeat skipOnboarding is idempotent
      const skippedAgain = await skipOnboarding(s.db, s.repo, s.ownerId);
      expect(skippedAgain).toEqual(skipped);
      expect(skippedAgain.revision).toBe(2);
    } finally {
      s.close();
    }
  });

  it('supports skipOnboarding directly for a brand-new user with no prior profile', async () => {
    const s = await setup();
    try {
      const skipped = await skipOnboarding(s.db, s.repo, s.ownerId);
      expect(skipped.onboardingCompleted).toBe(true);
      expect(skipped.onboardingStep).toBe(0);
      expect(skipped.revision).toBe(1);
      expect(await getUserProfile(s.repo, s.ownerId)).toEqual(skipped);
    } finally {
      s.close();
    }
  });

  it('rejects invalid profile inputs with INVALID_PROFILE and writes zero rows/outbox', async () => {
    const s = await setup();
    try {
      const invalidCases: {
        step: number;
        patch: Record<string, unknown>;
      }[] = [
        { step: 0, patch: { username: 'AB' } }, // too short + uppercase
        { step: 0, patch: { username: 'bad user' } }, // space
        { step: 0, patch: { displayName: '   ' } },
        { step: 0, patch: { trainingInterest: 'swimming' } },
        { step: 1, patch: { heightCm: 49 } },
        { step: 1, patch: { heightCm: 281 } },
        { step: 1, patch: { weightKg: 9 } },
        { step: 1, patch: { weightKg: 501 } },
        { step: 1, patch: { targetWeightKg: 5 } },
        { step: 1, patch: { birthDate: '2099-01-01' } },
        { step: 1, patch: { birthDate: '2026-02-30' } },
        { step: 3, patch: { weeklySessions: 15 } },
        { step: 3, patch: { weeklySessions: -1 } },
        { step: 3, patch: { availableEquipment: ['nonexistent_gear'] } },
        { step: 6, patch: {} },
        { step: -1, patch: {} },
      ];

      for (const testCase of invalidCases) {
        await expect(
          saveOnboardingStep(s.db, s.repo, s.ownerId, {
            step: testCase.step,
            patch: testCase.patch,
          }),
        ).rejects.toMatchObject({
          name: 'DomainError',
          code: 'INVALID_PROFILE',
        });
      }

      expect(await getUserProfile(s.repo, s.ownerId)).toBeNull();
      const outboxCount = await s.db.first<{ c: number }>(
        `SELECT COUNT(*) AS c FROM sync_queue WHERE entity_type = 'user_profiles'`,
      );
      expect(outboxCount?.c).toBe(0);
    } finally {
      s.close();
    }
  });

  it('supports post-onboarding updateUserProfile including clearing optional fields and finalPatch on completeOnboarding', async () => {
    const s = await setup();
    try {
      const completed = await completeOnboarding(s.db, s.repo, s.ownerId, {
        displayName: 'Sam',
        username: 'sam_fit',
        weightKg: 75,
        availableEquipment: ['barbell'],
      });
      expect(completed.onboardingCompleted).toBe(true);
      expect(completed.onboardingStep).toBe(6);
      expect(completed.username).toBe('sam_fit');

      s.clock.value = '2026-09-06T08:00:00.000Z';
      const updated = await updateUserProfile(s.db, s.repo, s.ownerId, {
        displayName: 'Sam Updated',
        weightKg: 73.5,
        username: null, // clear optional field
      });
      expect(updated.displayName).toBe('Sam Updated');
      expect(updated.weightKg).toBe(73.5);
      expect(updated.username).toBeUndefined();
      expect(updated.onboardingCompleted).toBe(true);
      expect(updated.onboardingStep).toBe(6);
      expect(updated.revision).toBe(2);

      // Invalid update throws INVALID_PROFILE and preserves previous revision
      await expect(
        updateUserProfile(s.db, s.repo, s.ownerId, { heightCm: 350 }),
      ).rejects.toMatchObject({ name: 'DomainError', code: 'INVALID_PROFILE' });

      const fetched = await getUserProfile(s.repo, s.ownerId);
      expect(fetched?.revision).toBe(2);
    } finally {
      s.close();
    }
  });

  it('enforces strict cross-owner isolation on reads and writes', async () => {
    const s = await setup();
    try {
      const ownerA = s.ownerId;
      const ownerB = randomUUID();
      const repoB = new EntityRepository(s.db, ownerB, {
        id: randomUUID,
        now: () => s.clock.value,
      });

      const profileA = await saveOnboardingStep(s.db, s.repo, ownerA, {
        step: 0,
        patch: { displayName: 'Owner A', username: 'owner_a' },
      });

      // Owner B cannot see Owner A's profile
      expect(await getUserProfile(repoB, ownerB)).toBeNull();
      // Mismatched repo/ownerId returns null on read and NOT_FOUND on writes
      expect(await getUserProfile(s.repo, ownerB)).toBeNull();
      await expect(
        saveOnboardingStep(s.db, s.repo, ownerB, {
          step: 0,
          patch: { displayName: 'Hijack' },
        }),
      ).rejects.toMatchObject({ name: 'DomainError', code: 'NOT_FOUND' });
      await expect(
        completeOnboarding(s.db, s.repo, ownerB),
      ).rejects.toMatchObject({ name: 'DomainError', code: 'NOT_FOUND' });
      await expect(skipOnboarding(s.db, s.repo, ownerB)).rejects.toMatchObject({
        name: 'DomainError',
        code: 'NOT_FOUND',
      });
      await expect(
        updateUserProfile(s.db, s.repo, ownerB, { displayName: 'Hijack' }),
      ).rejects.toMatchObject({ name: 'DomainError', code: 'NOT_FOUND' });

      // Owner B can independently create their own active profile in the same SQLite DB
      const profileB = await saveOnboardingStep(s.db, repoB, ownerB, {
        step: 0,
        patch: { displayName: 'Owner B', username: 'owner_b' },
      });
      expect(profileB.ownerId).toBe(ownerB);
      expect(profileB.id).not.toBe(profileA.id);

      // Owner A's profile remains completely intact
      const reloadedA = await getUserProfile(s.repo, ownerA);
      expect(reloadedA?.displayName).toBe('Owner A');
      expect(reloadedA?.username).toBe('owner_a');
    } finally {
      s.close();
    }
  });
});
