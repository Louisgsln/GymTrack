import { describe, expect, it } from 'vitest';
import { migrateLocalOwnerToAccount } from '../src/services/accountMigration';
import { installExerciseCatalog } from '../src/services/exerciseCatalog';
import {
  canonicalFoodInput,
  exerciseInput,
  nutritionGoalInput,
  savedMealInput,
  setup,
} from './helpers/database';

type App = Awaited<ReturnType<typeof setup>>;

async function seed(s: App, locale: string) {
  const exercises = await installExerciseCatalog(s.repo);
  const slots = await s.nutritionCore.ensureDefaultMealSlots(locale);
  const types = await s.healthProgress.ensureDefaultMeasurementTypes(locale);
  return { exercises, slots, types };
}

function importGuest(guest: App, account: App) {
  return migrateLocalOwnerToAccount(guest.db, account.db, {
    sourceOwnerId: guest.ownerId,
    targetAccountId: account.ownerId,
    confirmed: true,
    now: account.repo.runtime.now,
    requestId: 'first-import',
  });
}

describe('Existing guest imports on a bootstrapped account', () => {
  it('reuses the target defaults and redirects the guest activity in SQLite and the outbox', async ({
    onTestFinished,
  }) => {
    const guest = await setup();
    const account = await setup();
    onTestFinished(guest.close);
    onTestFinished(account.close);
    const before = await seed(guest, 'fr');
    const target = await seed(account, 'en');
    const diaryDate = '2026-09-05';
    const mealSlotId = before.slots[0]!.id;
    const guestExercise = await guest.repo.get(
      'exercises',
      before.exercises[0]!,
    );
    const custom = await guest.training.createExercise({
      ...exerciseInput,
      name: guestExercise.name,
    });
    const workout = await guest.training.start('Séance de reprise');
    await guest.training.addExercise(workout.id, guestExercise.id);
    await guest.training.addExercise(workout.id, custom.id);
    await guest.training.finish(workout.id);
    const routine = await guest.routines.create('Dos');
    await guest.routines.addExercise(routine.id, before.exercises[2]!);
    await guest.nutritionCore.quickLogFood({
      food: canonicalFoodInput(),
      diaryDate,
      mealSlotId,
      servings: 1,
    });
    await guest.db.transaction(async (tx) => {
      await guest.repo.save(
        'saved_meals',
        savedMealInput(guest.repo, {
          defaultMealSlotId: mealSlotId,
        }),
        tx,
      );
      await guest.repo.save(
        'nutrition_goals',
        nutritionGoalInput(guest.repo, {
          mealGoals: {
            [mealSlotId]: { calories: 550 },
            DINNER: { proteinG: 30 },
          },
        }),
        tx,
      );
    });
    await guest.healthProgress.logMeasurement({
      diaryDate,
      measurementTypeId: before.types[0]!.id,
      valueCanonical: 79,
    });
    const extraType = await guest.healthProgress.createMeasurementType({
      label: 'Mollet',
      unit: 'cm',
    });
    const extraSlot = await guest.nutritionCore.createMealSlot({
      label: 'Après la séance',
    });
    const result = await importGuest(guest, account);
    expect(result.tablesCopied).toMatchObject({
      exercises: 1,
      meal_slots: 1,
      measurement_types: 1,
    });
    expect(result.outboxOpsEnqueued).toBe(result.totalEntitiesMigrated);
    expect(await account.repo.list('exercises')).toHaveLength(
      target.exercises.length + 1,
    );
    expect(await account.nutritionCore.listMealSlots()).toHaveLength(
      target.slots.length + 1,
    );
    expect(await account.healthProgress.listMeasurementTypes()).toHaveLength(
      target.types.length + 1,
    );
    expect((await account.repo.get('meal_slots', extraSlot.id)).label).toBe(
      extraSlot.label,
    );
    expect(
      (await account.repo.get('measurement_types', extraType.id)).unit,
    ).toBe('cm');
    expect(
      (await account.repo.list('workout_exercises')).map((w) => w.exerciseId),
    ).toEqual([target.exercises[0], custom.id]);
    expect((await account.repo.list('routine_exercises'))[0]?.exerciseId).toBe(
      target.exercises[2],
    );
    expect((await account.repo.list('food_diary_entries'))[0]?.mealSlotId).toBe(
      target.slots[0]!.id,
    );
    expect((await account.repo.list('saved_meals'))[0]?.defaultMealSlotId).toBe(
      target.slots[0]!.id,
    );
    expect((await account.repo.list('nutrition_goals'))[0]?.mealGoals).toEqual({
      [target.slots[0]!.id]: { calories: 550 },
      DINNER: { proteinG: 30 },
    });
    expect(
      (await account.healthProgress.listMeasurementHistory())[0]
        ?.measurementTypeId,
    ).toBe(target.types[0]!.id);
    expect(await account.db.all('PRAGMA foreign_key_check')).toEqual([]);
    const synced = await account.db.all<{ payload: string }>(
      "SELECT payload FROM sync_queue WHERE entity_type IN ('measurement_entries', 'workout_exercises', 'food_diary_entries') ORDER BY rowid",
    );
    expect(synced.map((op) => JSON.parse(op.payload))).toMatchObject([
      { exerciseId: target.exercises[0], ownerId: account.ownerId },
      { exerciseId: custom.id, ownerId: account.ownerId },
      { mealSlotId: target.slots[0]!.id, ownerId: account.ownerId },
      { measurementTypeId: target.types[0]!.id, ownerId: account.ownerId },
    ]);
    expect(await importGuest(guest, account)).toEqual(result);
    expect((await guest.repo.list('food_diary_entries'))[0]?.mealSlotId).toBe(
      mealSlotId,
    );
    expect(await seed(account, 'fr')).toMatchObject({
      exercises: target.exercises,
    });
  });

  it('keeps the existing account profile and calorie target while importing guest activity', async ({
    onTestFinished,
  }) => {
    const guest = await setup();
    const account = await setup();
    onTestFinished(guest.close);
    onTestFinished(account.close);
    const profile = await account.authSync.completeOnboarding({
      displayName: 'Compte',
    });
    const original = await guest.authSync.completeOnboarding({
      displayName: 'Invité',
    });
    const currentGoal = nutritionGoalInput(account.repo);
    const guestGoal = nutritionGoalInput(guest.repo);
    await account.db.transaction((tx) =>
      account.repo.save('nutrition_goals', currentGoal, tx),
    );
    await guest.db.transaction((tx) =>
      guest.repo.save('nutrition_goals', guestGoal, tx),
    );
    const workout = await guest.training.start('Séance locale');
    const result = await importGuest(guest, account);
    expect(result.tablesCopied.user_profiles).toBeUndefined();
    expect(await guest.authSync.getUserProfile()).toEqual(original);
    expect(await account.repo.list('user_profiles')).toEqual([profile]);
    expect(await account.nutritionAdvanced.getActiveNutritionGoal()).toEqual(
      currentGoal,
    );
    expect(
      (await account.repo.get('nutrition_goals', guestGoal.id)).active,
    ).toBe(false);
    expect((await account.training.state()).active?.id).toBe(workout.id);
  });

  it('reopens only a skipped guest profile when registering on a fresh account', async ({
    onTestFinished,
  }) => {
    const guest = await setup();
    const account = await setup();
    onTestFinished(guest.close);
    onTestFinished(account.close);
    await account.db.run(
      "INSERT INTO local_settings(key, value) VALUES ('entry_choice', 'new')",
    );
    const skipped = await guest.authSync.completeOnboarding({
      displayName: 'Zoé',
    });
    await importGuest(guest, account);
    expect(await account.authSync.getUserProfile()).toMatchObject({
      ownerId: account.ownerId,
      displayName: 'Zoé',
      onboardingCompleted: false,
      completedAt: null,
    });
    expect(await guest.authSync.getUserProfile()).toEqual(skipped);
  });
});
