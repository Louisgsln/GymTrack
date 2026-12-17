import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalFoodInput, setup } from './helpers/database';
import { localDiaryDate } from '../src/features/nutrition/calculations';
import {
  buildFoodKey,
  computeEntryFromCanonicalFood,
  enumerateDateRange,
  getMonthCalendarDates,
  getWeekDates,
  shiftDiaryDate,
  summarizeDiaryEntries,
} from '../src/features/nutrition/diaryOperations';
import {
  archiveMealSlot,
  createMealSlot,
  deleteMealSlot,
  ensureDefaultMealSlots,
  listMealSlots,
  matchLegacyMealSlot,
  mealSlotSeedReceiptKey,
  renameMealSlot,
  reorderMealSlots,
} from '../src/services/mealSlots';
import {
  bulkCopyEntries,
  bulkDeleteEntries,
  bulkDuplicateEntries,
  bulkMoveEntries,
  copyMeal,
  copyPreviousMeal,
  deleteDiaryEntry,
  deleteFoodNote,
  getDateRangeCalendarSummary,
  getDayDiary,
  getFrequentFoods,
  getNutritionPrefs,
  getRecentFoods,
  isFavoriteFood,
  listFavoriteFoods,
  listFoodNotes,
  logFoodAcrossDates,
  moveDiaryEntry,
  quickAddNutrition,
  quickLogFood,
  saveFoodNote,
  setNutritionPrefs,
  toggleFavoriteFood,
  updateDiaryEntry,
} from '../src/services/nutritionDiary';
import { DomainError } from '../src/utils/errors';
import type { CanonicalFoodItem } from '../src/types/nutrition';

async function countSyncOps(
  db: Awaited<ReturnType<typeof setup>>['db'],
  entityType?: string,
): Promise<number> {
  const row = entityType
    ? await db.first<{ count: number }>(
        'SELECT COUNT(*) as count FROM sync_queue WHERE entity_type = ?',
        [entityType],
      )
    : await db.first<{ count: number }>(
        'SELECT COUNT(*) as count FROM sync_queue',
      );
  return Number(row?.count ?? 0);
}

describe('pure date helpers & nutrient summarization', () => {
  it('shifts dates across months, years, and leap years without DST drift', () => {
    expect(shiftDiaryDate('2024-02-28', 1)).toBe('2024-02-29');
    expect(shiftDiaryDate('2024-02-29', 1)).toBe('2024-03-01');
    expect(shiftDiaryDate('2026-01-01', -1)).toBe('2025-12-31');
    expect(shiftDiaryDate('2026-03-29', 1)).toBe('2026-03-30');
    expect(() => shiftDiaryDate('2026-02-30', 1)).toThrow(DomainError);
    expect(() => shiftDiaryDate('2026-09-05', 1.5)).toThrow(DomainError);
  });

  it('computes week dates, month dates, and enforces range bounds', () => {
    // 2026-09-05 is a Saturday
    expect(getWeekDates('2026-09-05')).toEqual([
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
      '2026-09-05',
      '2026-09-06',
    ]);
    expect(getWeekDates('2026-09-05', 0)).toEqual([
      '2026-08-30',
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
      '2026-09-05',
    ]);

    expect(getMonthCalendarDates(2024, 2)).toHaveLength(29);
    expect(getMonthCalendarDates(2026, 2)).toHaveLength(28);
    expect(getMonthCalendarDates(2026, 9)[0]).toBe('2026-09-01');
    expect(getMonthCalendarDates(2026, 9)[29]).toBe('2026-09-30');
    expect(() => getMonthCalendarDates(2026, 13)).toThrow(DomainError);

    expect(enumerateDateRange('2026-09-01', '2026-09-03')).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
    ]);
    expect(() => enumerateDateRange('2026-09-10', '2026-09-05')).toThrow(
      new DomainError('INVALID_DATE_RANGE'),
    );
    expect(() => enumerateDateRange('2026-09-01', '2026-10-05')).toThrow(
      new DomainError('INVALID_DATE_RANGE'),
    );
  });

  it('computes scaled fractional servings accurately for g, ml, and serving base units', () => {
    const milk: CanonicalFoodItem = canonicalFoodInput({
      id: 'milk-1',
      name: 'Whole Milk',
      baseQuantity: 100,
      baseUnit: 'ml',
      nutrients: {
        energy_kcal: { value: 64, unit: 'kcal' },
        protein: { value: 3.3, unit: 'g' },
        carbohydrates: { value: 4.8, unit: 'g' },
        fat: { value: 3.5, unit: 'g' },
      },
      servings: [
        {
          id: 'cup',
          label: '1 cup (250 ml)',
          unit: 'cup',
          amount: 1,
          mlVolume: 250,
          isDefault: true,
        },
      ],
    });
    const computed = computeEntryFromCanonicalFood(milk, 'cup', 0.5);
    expect(computed.nutrients.energy_kcal?.value).toBeCloseTo(80, 6);
    expect(computed.nutrients.protein?.value).toBeCloseTo(4.125, 6);
    expect(computed.foodSnapshot.calories).toBeCloseTo(80, 6);
    expect(computed.foodSnapshot.fiberG).toBeUndefined();

    const bar: CanonicalFoodItem = canonicalFoodInput({
      id: 'bar-1',
      name: 'Protein Bar',
      baseQuantity: 1,
      baseUnit: 'serving',
      nutrients: {
        energy_kcal: { value: 210, unit: 'kcal' },
        protein: { value: 20, unit: 'g' },
      },
      servings: [
        {
          id: 'bar',
          label: '1 bar (60 g)',
          unit: 'serving',
          amount: 1,
          gramWeight: 60,
          isDefault: true,
        },
      ],
    });
    const computedBar = computeEntryFromCanonicalFood(bar, 'bar', 1.5);
    expect(computedBar.nutrients.energy_kcal?.value).toBeCloseTo(315, 6);
    expect(computedBar.grams).toBeCloseTo(90, 6);
    expect(() => computeEntryFromCanonicalFood(bar, 'missing', 1)).toThrow(
      new DomainError('INVALID_SERVING'),
    );
    expect(() => computeEntryFromCanonicalFood(bar, 'bar', 0)).toThrow(
      new DomainError('INVALID_SERVING'),
    );
  });
});

describe('meal slots (§39)', () => {
  it('seeds 4 default meal slots idempotently under concurrent & repeated calls', async () => {
    const s = await setup();
    try {
      const [first, second, third] = await Promise.all([
        ensureDefaultMealSlots(s.db, s.repo, s.ownerId, 'en'),
        ensureDefaultMealSlots(s.db, s.repo, s.ownerId, 'en'),
        ensureDefaultMealSlots(s.db, s.repo, s.ownerId, 'fr'),
      ]);

      expect(first.map((slot) => slot.key)).toEqual([
        'BREAKFAST',
        'LUNCH',
        'DINNER',
        'SNACKS',
      ]);
      expect(second.map((slot) => slot.id)).toEqual(
        first.map((slot) => slot.id),
      );
      expect(third.map((slot) => slot.id)).toEqual(
        first.map((slot) => slot.id),
      );
      expect(first.map((slot) => slot.position)).toEqual([0, 1, 2, 3]);

      const receipt = await s.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [mealSlotSeedReceiptKey(s.ownerId)],
      );
      expect(receipt).not.toBeNull();
      expect(await countSyncOps(s.db, 'meal_slots')).toBe(4);
    } finally {
      s.close();
    }
  });

  it('supports unlimited custom slots, rename, reorder, and archive/delete without losing diary history', async () => {
    const s = await setup();
    try {
      const defaults = await ensureDefaultMealSlots(
        s.db,
        s.repo,
        s.ownerId,
        'fr',
      );
      expect(defaults[0]?.label).toBe('Petit-déjeuner');

      const preWorkout = await createMealSlot(s.db, s.repo, s.ownerId, {
        label: '  Pre-Workout  ',
      });
      const postWorkout = await createMealSlot(s.db, s.repo, s.ownerId, {
        label: 'Post-Workout',
        key: 'POST_WORKOUT',
      });
      const lateSnack = await createMealSlot(s.db, s.repo, s.ownerId, {
        label: 'Pre-Workout',
      });
      expect(preWorkout.label).toBe('Pre-Workout');
      expect(preWorkout.position).toBe(4);
      expect(postWorkout.key).toBe('POST_WORKOUT');
      expect(lateSnack.key).not.toBe(preWorkout.key);

      await expect(
        createMealSlot(s.db, s.repo, s.ownerId, {
          label: 'Duplicate Key',
          key: 'POST_WORKOUT',
        }),
      ).rejects.toThrow(new DomainError('MEAL_SLOT_DUPLICATE'));

      const renamed = await renameMealSlot(
        s.repo,
        s.ownerId,
        preWorkout.id,
        'Intra-Workout',
      );
      expect(renamed.label).toBe('Intra-Workout');

      const currentOrder = (await listMealSlots(s.repo, s.ownerId)).map(
        (slot) => slot.id,
      );
      const reversed = [...currentOrder].reverse();
      const reordered = await reorderMealSlots(
        s.db,
        s.repo,
        s.ownerId,
        reversed,
      );
      expect(reordered.map((slot) => slot.id)).toEqual(reversed);
      expect(reordered.map((slot) => slot.position)).toEqual([
        0, 1, 2, 3, 4, 5, 6,
      ]);

      // Log historical entries to postWorkout and lateSnack, then archive one and delete the other
      const entryInArchived = await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({ name: 'Banana' }),
        diaryDate: '2026-09-05',
        mealSlotId: postWorkout.id,
        servings: 1,
      });
      const entryInDeleted = await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({ name: 'Casein Shake' }),
        diaryDate: '2026-09-05',
        mealSlotId: lateSnack.id,
        servings: 1,
      });

      const archived = await archiveMealSlot(s.repo, s.ownerId, postWorkout.id);
      expect(archived.archived).toBe(true);
      const deleted = await deleteMealSlot(s.repo, s.ownerId, lateSnack.id);
      expect(deleted.deletedAt).not.toBeNull();

      const activeSlots = await listMealSlots(s.repo, s.ownerId);
      expect(activeSlots.some((slot) => slot.id === postWorkout.id)).toBe(
        false,
      );
      expect(activeSlots.some((slot) => slot.id === lateSnack.id)).toBe(false);

      const withArchived = await listMealSlots(s.repo, s.ownerId, {
        includeArchived: true,
      });
      expect(withArchived.some((slot) => slot.id === postWorkout.id)).toBe(
        true,
      );
      expect(withArchived.some((slot) => slot.id === lateSnack.id)).toBe(false);

      // Historical diary entries referencing archived/deleted slots remain intact and counted!
      const diary = await getDayDiary(s.db, s.repo, s.ownerId, '2026-09-05');
      expect(diary.dayTotals.entryCount).toBe(2);
      expect(diary.unassignedEntries.map((entry) => entry.id)).toEqual([
        entryInArchived.id,
        entryInDeleted.id,
      ]);
      expect(diary.dayTotals.calories).toBeCloseTo(330, 6);
    } finally {
      s.close();
    }
  });

  it('repairs missing defaults after seeding without duplicating meals, foods or sync operations', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      const seeded = await core.ensureDefaultMealSlots('fr');
      const [breakfast, lunch, dinner, snacks] = seeded;
      const custom = await core.createMealSlot({
        label: 'Goûter',
        diaryDate: '2026-09-04',
      });
      await core.deleteMealSlot(lunch!.id, {
        diaryDate: '2026-09-03',
        entryIds: [],
      });
      const food = await core.quickLogFood({
        diaryDate: '2026-09-04',
        mealSlotId: dinner!.id,
        food: canonicalFoodInput(),
        servings: 1,
      });

      // Simulate an incomplete local copy after sync, with a stale seed receipt.
      await s.db.run('DELETE FROM meal_slots WHERE id = ?', [breakfast!.id]);
      await core.archiveMealSlot(snacks!.id);
      const writesBefore = await countSyncOps(s.db, 'meal_slots');
      const [week, sameDay] = await Promise.all([
        core.getDiaryWeek('2026-09-04'),
        core.getDayDiary('2026-09-04'),
      ]);
      const ids = seeded.map((slot) => slot.id);
      expect(sameDay.slots.map((slot) => slot.id)).toEqual([...ids, custom.id]);
      expect(week['2026-09-04']!.entriesBySlot[dinner!.id]).toEqual([food]);
      expect(week['2026-09-03']!.slots.map((slot) => slot.id)).toEqual(
        ids.filter((id) => id !== lunch!.id),
      );
      expect(week['2026-09-05']!.dayTotals.entryCount).toBe(0);
      for (const day of Object.values(await core.getDiaryWeek('2026-09-12'))) {
        expect(day.slots.map((slot) => slot.id)).toEqual([...ids, custom.id]);
        expect(day.dayTotals.entryCount).toBe(0);
      }
      // The pending create is reused and the pending archive is coalesced.
      expect(await countSyncOps(s.db, 'meal_slots')).toBe(writesBefore);
      expect(await countSyncOps(s.db, 'food_diary_entries')).toBe(1);
    } finally {
      s.close();
    }
  });

  it('restores a migrated default under its old ID and keeps all one-day removals', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      const migrated = await s.db.transaction((tx) =>
        s.repo.save(
          'meal_slots',
          {
            ...s.repo.base(),
            key: 'BREAKFAST',
            label: 'Petit-déjeuner',
            position: 0,
            isDefault: true,
            hiddenDates: ['2026-09-01'],
          },
          tx,
        ),
      );
      await core.ensureDefaultMealSlots('fr');
      const removed = await core.deleteMealSlot(migrated.id);
      const deletedDay = localDiaryDate(new Date(removed.deletedAt!));
      const next = await core.getDayDiary(shiftDiaryDate(deletedDay, 1));
      expect(next.slots).toHaveLength(4);
      expect(next.slots[0]?.id).toBe(migrated.id);
      for (const date of ['2026-09-01', deletedDay]) {
        expect(
          (await core.getDayDiary(date)).slots.map((slot) => slot.id),
        ).not.toContain(migrated.id);
      }
      expect(await s.repo.list('meal_slots')).toHaveLength(4);
    } finally {
      s.close();
    }
  });

  it('persists visible meal order across dates and reopening without moving foods between same-name meals', async () => {
    const ownerId = randomUUID();
    const path = join(tmpdir(), 'orbit-meals-' + ownerId + '.sqlite');
    let session = await setup(path, ownerId);
    try {
      const core = session.nutritionCore;
      const [breakfast, lunch, dinner, snacks] =
        await core.ensureDefaultMealSlots('fr');
      const extra = await core.createMealSlot({ label: breakfast!.label });
      const archived = await core.createMealSlot({ label: 'Avant séance' });
      const removed = await core.createMealSlot({ label: 'Après séance' });
      await core.archiveMealSlot(archived.id);
      await core.deleteMealSlot(removed.id);
      const days = ['2026-09-04', '2026-09-05'];
      for (const diaryDate of days) {
        await core.quickLogFood({
          diaryDate,
          mealSlotId: diaryDate === days[0] ? breakfast!.id : extra.id,
          food: canonicalFoodInput(),
          servings: 1,
        });
      }
      const before = await Promise.all(days.map(core.getDayDiary));
      const order = [
        extra.id,
        breakfast!.id,
        lunch!.id,
        dinner!.id,
        snacks!.id,
      ];
      await core.reorderMealSlots(order);
      await expect(core.reorderMealSlots(order.slice(1))).rejects.toThrow(
        new DomainError('CONFLICT'),
      );
      session.close();
      session = await setup(path, ownerId);
      await session.nutritionCore.ensureDefaultMealSlots('fr');
      for (const day of before) {
        const after = await session.nutritionCore.getDayDiary(day.diaryDate);
        expect(after.slots.map((slot) => slot.id)).toEqual(order);
        expect(after.entriesBySlot).toEqual(day.entriesBySlot);
        expect(after.dayTotals).toEqual(day.dayTotals);
      }
      expect(await countSyncOps(session.db, 'food_diary_entries')).toBe(2);
    } finally {
      session.close();
      rmSync(path, { force: true });
    }
  });

  it('restores a previously deleted default once with its original ID, leaving deleted custom meals alone', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      const breakfast = (await core.ensureDefaultMealSlots('fr'))[0]!;
      const custom = await core.createMealSlot({ label: 'Goûter' });
      const removed = await core.deleteMealSlot(breakfast.id);
      await core.deleteMealSlot(custom.id);
      await s.db.run('UPDATE local_settings SET key = ? WHERE key = ?', [
        'meal-slots-seeded:' + s.ownerId + ':v1',
        mealSlotSeedReceiptKey(s.ownerId),
      ]);
      const day = localDiaryDate(new Date(removed.deletedAt!));
      const restored = await core.ensureDefaultMealSlots('fr');
      expect(restored).toHaveLength(4);
      expect(await core.ensureDefaultMealSlots('fr')).toEqual(restored);
      expect(
        (await core.getDayDiary(day)).slots.map((slot) => slot.id),
      ).not.toContain(breakfast.id);
      const next = await core.getDayDiary(shiftDiaryDate(day, 1));
      expect(next.entriesBySlot[breakfast.id]).toEqual([]);
      expect(next.slots.map((slot) => slot.id)).not.toContain(custom.id);
    } finally {
      s.close();
    }
  });

  it('hides defaults only on selected dates and keeps custom meals from their start through the day before removal', async () => {
    const ownerId = randomUUID();
    const path = join(tmpdir(), 'cime-meal-dates-' + ownerId + '.sqlite');
    let session = await setup(path, ownerId);
    try {
      const core = session.nutritionCore;
      const breakfast = (await core.ensureDefaultMealSlots('fr'))[0]!;
      const extra = await core.createMealSlot({
        label: 'Goûter',
        diaryDate: '2026-12-30',
      });
      const previous = await core.quickLogFood({
        diaryDate: '2026-12-30',
        mealSlotId: extra.id,
        food: canonicalFoodInput(),
        servings: 1,
      });
      const removed = await core.quickLogFood({
        diaryDate: '2027-01-01',
        mealSlotId: extra.id,
        food: canonicalFoodInput(),
        servings: 1,
      });
      await core.deleteMealSlot(extra.id, {
        diaryDate: '2027-01-01',
        entryIds: [removed.id],
      });
      for (const diaryDate of ['2026-12-30', '2027-01-01', '2026-12-30']) {
        await core.deleteMealSlot(breakfast.id, { diaryDate, entryIds: [] });
      }
      session.close();
      session = await setup(path, ownerId);
      await session.nutritionCore.ensureDefaultMealSlots('fr');
      const diary = session.nutritionCore.getDayDiary;
      const ids = async (date: string) =>
        (await diary(date)).slots.map((slot) => slot.id);
      expect(await ids('2026-12-29')).not.toContain(extra.id);
      expect(await ids('2026-12-29')).toContain(breakfast.id);
      expect(await ids('2026-12-30')).not.toContain(breakfast.id);
      expect((await diary('2026-12-30')).entriesBySlot[extra.id]).toEqual([
        previous,
      ]);
      expect((await diary('2026-12-31')).entriesBySlot[breakfast.id]).toEqual(
        [],
      );
      expect((await diary('2026-12-31')).entriesBySlot[extra.id]).toEqual([]);
      expect(await ids('2027-01-01')).not.toContain(extra.id);
      expect(await ids('2027-01-01')).not.toContain(breakfast.id);
      expect((await diary('2027-01-01')).dayTotals.entryCount).toBe(0);
      expect(await ids('2027-01-02')).toContain(breakfast.id);
      expect(await ids('2027-01-02')).not.toContain(extra.id);
      const again = await session.nutritionCore.createMealSlot({
        label: 'Goûter',
        diaryDate: '2027-01-03',
      });
      expect(await ids('2027-01-02')).not.toContain(again.id);
      expect(await ids('2027-01-04')).toContain(again.id);
      expect(await ids('2027-01-04')).not.toContain(extra.id);
    } finally {
      session.close();
      rmSync(path, { force: true });
    }
  });

  it('reorders only visible meals and preserves foods entered in advance without repeating them', async () => {
    const { nutritionCore: core, close } = await setup();
    try {
      const [a, b, c, d] = (await core.ensureDefaultMealSlots('fr')).map(
        (slot) => slot.id,
      );
      const date = '2026-12-16';
      const tomorrow = shiftDiaryDate(date, 1);
      const custom = await core.createMealSlot({
        label: 'Goûter',
        diaryDate: date,
      });
      const planned = await core.quickLogFood({
        diaryDate: tomorrow,
        mealSlotId: custom.id,
        food: canonicalFoodInput(),
        servings: 1,
      });
      await core.deleteMealSlot(b!, { diaryDate: date, entryIds: [] });
      await core.deleteMealSlot(custom.id, { diaryDate: date, entryIds: [] });
      const order = [d!, a!, c!];
      await expect(core.reorderMealSlots([d!, a!, b!], date)).rejects.toThrow(
        new DomainError('CONFLICT'),
      );
      expect(
        (await core.reorderMealSlots(order, date)).map((slot) => slot.id),
      ).toEqual(order);
      expect(
        (await core.getDayDiary(date)).slots.map((slot) => slot.id),
      ).toEqual(order);
      const next = await core.getDayDiary(tomorrow);
      expect(next.slots.map((slot) => slot.id)).toEqual([
        d,
        b,
        a,
        c,
        custom.id,
      ]);
      expect(next.entriesBySlot[custom.id]).toEqual([planned]);
      expect(
        (await core.getDayDiary(shiftDiaryDate(date, 2))).slots.map(
          (slot) => slot.id,
        ),
      ).toEqual([d, b, a, c]);
    } finally {
      close();
    }
  });

  it('keeps older name-only foods on the original meal when a namesake moves above it', async () => {
    const { nutritionCore: core, close } = await setup();
    try {
      const slots = await core.ensureDefaultMealSlots('fr');
      const breakfast = slots[0]!;
      const copy = await core.createMealSlot({ label: breakfast.label });
      const legacy = await core.quickLogFood({
        diaryDate: '2026-09-05',
        mealSlotId: null,
        mealName: breakfast.label,
        food: canonicalFoodInput(),
        servings: 1,
      });
      const reordered = await core.reorderMealSlots([
        copy.id,
        ...slots.map((slot) => slot.id),
      ]);
      expect(matchLegacyMealSlot(reordered, legacy.meal)?.id).toBe(
        breakfast.id,
      );
      await expect(
        core.deleteMealSlot(copy.id, {
          diaryDate: legacy.diaryDate,
          entryIds: [legacy.id],
        }),
      ).rejects.toThrow(new DomainError('CONFLICT'));
    } finally {
      close();
    }
  });

  it('rolls back stale meal deletions and matches older entries by meal name', async () => {
    const s = await setup();
    try {
      const [breakfast, lunch] =
        await s.nutritionCore.ensureDefaultMealSlots('fr');
      const diaryDate = '2026-09-05';
      const food = {
        diaryDate,
        mealSlotId: breakfast!.id,
        food: canonicalFoodInput({ name: 'Banane' }),
        servings: 1,
      };
      const current = await s.nutritionCore.quickLogFood(food);
      const legacy = await s.nutritionCore.quickLogFood({
        ...food,
        mealSlotId: null,
        mealName: 'Breakfast',
      });
      const otherMeal = await s.nutritionCore.quickLogFood({
        ...food,
        mealSlotId: lunch!.id,
      });
      const otherDay = await s.nutritionCore.quickLogFood({
        ...food,
        diaryDate: '2026-09-04',
      });
      const before = await s.nutritionCore.getDayDiary(diaryDate);
      for (const staleEntry of [otherDay, otherMeal]) {
        await expect(
          s.nutritionCore.deleteMealSlot(breakfast!.id, {
            diaryDate,
            entryIds: [current.id, staleEntry.id],
          }),
        ).rejects.toThrow(new DomainError('CONFLICT'));
        expect(await s.nutritionCore.getDayDiary(diaryDate)).toEqual(before);
      }

      await s.nutritionCore.deleteMealSlot(breakfast!.id, {
        diaryDate,
        entryIds: [current.id, legacy.id],
      });
      const after = await s.nutritionCore.getDayDiary(diaryDate);
      expect(after.unassignedEntries).toEqual([]);
      expect(after.dayTotals.entryCount).toBe(1);
      expect(after.entriesBySlot[lunch!.id]).toEqual([otherMeal]);
      expect(after.slots.map((slot) => slot.id)).not.toContain(breakfast!.id);
      const previous = await s.nutritionCore.getDayDiary(otherDay.diaryDate);
      expect(previous.entriesBySlot[breakfast!.id]).toEqual([otherDay]);
      const next = await s.nutritionCore.getDayDiary(
        shiftDiaryDate(diaryDate, 1),
      );
      expect(next.entriesBySlot[breakfast!.id]).toEqual([]);
    } finally {
      s.close();
    }
  });
});

describe('diary queries, summaries, recents, frequents, favorites (§40-§41, §52-§54)', () => {
  it('summarizes day & calendar ranges while keeping unknown optional micronutrients undefined', async () => {
    const s = await setup();
    try {
      const slots = await ensureDefaultMealSlots(s.db, s.repo, s.ownerId);
      const breakfast = slots[0]!;
      const lunch = slots[1]!;

      // Entry 1 has NO fiber/sugars/sugarAlcohols/sodium
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({
          id: 'chicken',
          name: 'Chicken Breast',
          nutrients: {
            energy_kcal: { value: 165, unit: 'kcal' },
            protein: { value: 31, unit: 'g' },
            carbohydrates: { value: 0, unit: 'g' },
            fat: { value: 3.6, unit: 'g' },
          },
        }),
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        servings: 1,
      });

      const dayWithUnknownMicros = await getDayDiary(
        s.db,
        s.repo,
        s.ownerId,
        '2026-09-05',
      );
      expect(dayWithUnknownMicros.dayTotals.calories).toBe(165);
      expect(dayWithUnknownMicros.dayTotals.fiber).toBeUndefined();
      expect(dayWithUnknownMicros.dayTotals.sugars).toBeUndefined();
      expect(dayWithUnknownMicros.dayTotals.sugarAlcohols).toBeUndefined();
      expect(dayWithUnknownMicros.dayTotals.sodium).toBeUndefined();
      expect(
        dayWithUnknownMicros.slotTotals[breakfast.id]?.fiber,
      ).toBeUndefined();
      expect(dayWithUnknownMicros.slotTotals[lunch.id]?.entryCount).toBe(0);
      expect(dayWithUnknownMicros.slotTotals[lunch.id]?.fiber).toBeUndefined();

      // Entry 2 explicitly reports fiber=0 and sodium=250mg
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({
          id: 'broth',
          name: 'Broth',
          nutrients: {
            energy_kcal: { value: 20, unit: 'kcal' },
            protein: { value: 2, unit: 'g' },
            carbohydrates: { value: 1, unit: 'g' },
            fat: { value: 0.5, unit: 'g' },
            fiber: { value: 0, unit: 'g' },
            sodium: { value: 250, unit: 'mg' },
          },
        }),
        diaryDate: '2026-09-05',
        mealSlotId: lunch.id,
        servings: 2,
      });

      const updatedDay = await getDayDiary(
        s.db,
        s.repo,
        s.ownerId,
        '2026-09-05',
      );
      expect(updatedDay.dayTotals.entryCount).toBe(2);
      expect(updatedDay.dayTotals.calories).toBeCloseTo(205, 6);
      expect(updatedDay.dayTotals.fiber).toBe(0);
      expect(updatedDay.dayTotals.sodium).toBeCloseTo(500, 6);
      expect(updatedDay.dayTotals.sugars).toBeUndefined();
      expect(updatedDay.slotTotals[breakfast.id]?.fiber).toBeUndefined();
      expect(updatedDay.slotTotals[lunch.id]?.fiber).toBe(0);

      // Verify summarizeDiaryEntries directly ignores soft-deleted entries
      const allEntries = await s.repo.list('food_diary_entries');
      const directSummary = summarizeDiaryEntries(allEntries, slots);
      expect(directSummary.dayTotals.calories).toBeCloseTo(205, 6);

      // Calendar range summary
      const calendar = await getDateRangeCalendarSummary(
        s.repo,
        s.ownerId,
        '2026-09-04',
        '2026-09-06',
      );
      expect(calendar).toHaveLength(3);
      expect(calendar[0]).toEqual({
        diaryDate: '2026-09-04',
        entryCount: 0,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
      });
      expect(calendar[1]?.calories).toBeCloseTo(205, 6);
      expect(calendar[1]?.sodium).toBeCloseTo(500, 6);
      expect(calendar[1]?.sugars).toBeUndefined();
    } finally {
      s.close();
    }
  });

  it('projects recents, frequents with windowDays, and persists favorites', async () => {
    const s = await setup();
    try {
      const slots = await ensureDefaultMealSlots(s.db, s.repo, s.ownerId);
      const breakfast = slots[0]!;

      const oats = canonicalFoodInput({
        id: 'oats-1',
        provider: 'INTERNAL',
        externalId: 'oats-ext',
        name: 'Rolled Oats',
      });
      const eggs = canonicalFoodInput({
        id: 'eggs-1',
        provider: 'CUSTOM',
        name: 'Farm Eggs',
      });
      const yogurt = canonicalFoodInput({
        id: 'yogurt-1',
        provider: 'OPEN_FOOD_FACTS',
        externalId: '3017620422003',
        name: 'Greek Yogurt',
      });

      s.clock.value = '2026-08-15T08:00:00.000Z';
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: yogurt,
        diaryDate: '2026-08-15',
        mealSlotId: breakfast.id,
        servings: 1,
      });
      s.clock.value = '2026-08-16T08:00:00.000Z';
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: yogurt,
        diaryDate: '2026-08-16',
        mealSlotId: breakfast.id,
        servings: 1,
      });
      s.clock.value = '2026-08-17T08:00:00.000Z';
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: yogurt,
        diaryDate: '2026-08-17',
        mealSlotId: breakfast.id,
        servings: 1,
      });

      s.clock.value = '2026-09-03T08:00:00.000Z';
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: oats,
        diaryDate: '2026-09-03',
        mealSlotId: breakfast.id,
        servings: 0.75,
      });
      s.clock.value = '2026-09-04T08:00:00.000Z';
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: oats,
        diaryDate: '2026-09-04',
        mealSlotId: breakfast.id,
        servings: 1.25,
      });
      s.clock.value = '2026-09-05T08:00:00.000Z';
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: eggs,
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        servings: 2,
      });

      const recents = await getRecentFoods(s.repo, s.ownerId, 10);
      expect(recents.map((item) => item.foodKey)).toEqual([
        'custom:eggs-1',
        'internal:oats-ext',
        'open_food_facts:3017620422003',
      ]);
      expect(recents[1]?.lastServings).toBe(1.25);
      expect(recents[1]?.frequency).toBe(2);

      // All-time frequents: yogurt (3) > oats (2) > eggs (1)
      const allTimeFreq = await getFrequentFoods(s.repo, s.ownerId, {
        limit: 10,
      });
      expect(allTimeFreq.map((item) => item.name)).toEqual([
        'Greek Yogurt',
        'Rolled Oats',
        'Farm Eggs',
      ]);

      // Last 7 days frequents: oats (2) > eggs (1), yogurt excluded
      const weekFreq = await getFrequentFoods(s.repo, s.ownerId, {
        limit: 10,
        windowDays: 7,
        referenceDate: '2026-09-05',
      });
      expect(weekFreq.map((item) => item.name)).toEqual([
        'Rolled Oats',
        'Farm Eggs',
      ]);

      // Favorites persistence & toggle
      const favKey = buildFoodKey({
        provider: 'INTERNAL',
        externalId: 'oats-ext',
        foodId: 'oats-1',
      });
      expect(await isFavoriteFood(s.db, s.ownerId, favKey)).toBe(false);

      const added = await toggleFavoriteFood(s.db, s.ownerId, {
        foodId: 'oats-1',
        provider: 'INTERNAL',
        externalId: 'oats-ext',
        name: 'Rolled Oats',
        addedAt: '2026-09-05T09:00:00.000Z',
      });
      expect(added.isFavorite).toBe(true);
      expect(await isFavoriteFood(s.db, s.ownerId, favKey)).toBe(true);
      expect(await listFavoriteFoods(s.db, s.ownerId)).toHaveLength(1);

      const removed = await toggleFavoriteFood(s.db, s.ownerId, {
        foodId: 'oats-1',
        provider: 'INTERNAL',
        externalId: 'oats-ext',
        name: 'Rolled Oats',
        addedAt: '2026-09-05T09:05:00.000Z',
      });
      expect(removed.isFavorite).toBe(false);
      expect(await isFavoriteFood(s.db, s.ownerId, favKey)).toBe(false);
      expect(await listFavoriteFoods(s.db, s.ownerId)).toHaveLength(0);
    } finally {
      s.close();
    }
  });
});

describe('quick log, snapshot immutability, quick add, update & delete (§55, §61)', () => {
  it('preserves immutable snapshots when source CanonicalFoodItem mutates and deduplicates retries via requestId', async () => {
    const s = await setup();
    try {
      const slots = await ensureDefaultMealSlots(s.db, s.repo, s.ownerId);
      const lunch = slots[1]!;

      const mutableFood = canonicalFoodInput({
        id: 'steak-1',
        name: 'Sirloin Steak',
        brand: 'Butcher Co',
        nutrients: {
          energy_kcal: { value: 200, unit: 'kcal' },
          protein: { value: 26, unit: 'g' },
          carbohydrates: { value: 0, unit: 'g' },
          fat: { value: 10, unit: 'g' },
        },
        servings: [
          {
            id: 'serving-150g',
            label: '1 steak (150 g)',
            unit: 'serving',
            amount: 1,
            gramWeight: 150,
            isDefault: true,
          },
        ],
      });

      const logged = await quickLogFood(s.db, s.repo, s.ownerId, {
        food: mutableFood,
        diaryDate: '2026-09-05',
        mealSlotId: lunch.id,
        servingId: 'serving-150g',
        servings: 1.5,
        note: 'Medium rare',
        requestId: 'req-quick-log-1',
      });

      // Mutate source food in place after logging
      mutableFood.name = 'CHANGED NAME';
      mutableFood.brand = 'CHANGED BRAND';
      mutableFood.nutrients.energy_kcal = { value: 999, unit: 'kcal' };
      mutableFood.nutrients.protein = { value: 99, unit: 'g' };

      const stored = await s.repo.get('food_diary_entries', logged.id);
      expect(stored.name).toBe('Sirloin Steak');
      expect(stored.foodBrand).toBe('Butcher Co');
      expect(stored.grams).toBeCloseTo(225, 6);
      expect(stored.nutrients.energy_kcal?.value).toBeCloseTo(450, 6);
      expect(stored.nutrients.protein?.value).toBeCloseTo(58.5, 6);
      expect(stored.foodSnapshot?.calories).toBeCloseTo(450, 6);
      expect(stored.foodSnapshot?.name).toBe('Sirloin Steak');

      // Idempotent retry returns the exact same entry without enqueueing another sync op
      const opsBefore = await countSyncOps(s.db, 'food_diary_entries');
      const retry = await quickLogFood(s.db, s.repo, s.ownerId, {
        food: mutableFood,
        diaryDate: '2026-09-05',
        mealSlotId: lunch.id,
        servingId: 'serving-150g',
        servings: 1.5,
        requestId: 'req-quick-log-1',
      });
      expect(retry.id).toBe(logged.id);
      expect(retry.nutrients.energy_kcal?.value).toBeCloseTo(450, 6);
      expect(await countSyncOps(s.db, 'food_diary_entries')).toBe(opsBefore);

      // Update servings rescales proportionally without touching source food
      const updated = await updateDiaryEntry(s.repo, s.ownerId, logged.id, {
        servings: 0.75,
        note: 'Half portion',
        timestampHidden: true,
        mealSlotId: slots[2]!.id,
      });
      expect(updated.nutrients.energy_kcal?.value).toBeCloseTo(225, 6);
      expect(updated.grams).toBeCloseTo(112.5, 6);
      expect(updated.note).toBe('Half portion');
      expect(updated.timestampHidden).toBe(true);
      expect(updated.mealSlotId).toBe(slots[2]!.id);
      expect(updated.meal).toBe('Dinner');

      // Soft-delete
      const deleted = await deleteDiaryEntry(s.repo, s.ownerId, logged.id);
      expect(deleted.deletedAt).not.toBeNull();
      const diary = await getDayDiary(s.db, s.repo, s.ownerId, '2026-09-05');
      expect(diary.dayTotals.entryCount).toBe(0);
    } finally {
      s.close();
    }
  });

  it('supports upgraded Quick Add with fiber & sugar alcohols, validation, and idempotency', async () => {
    const s = await setup();
    try {
      const slots = await ensureDefaultMealSlots(s.db, s.repo, s.ownerId);
      const snack = slots[3]!;

      const entry = await quickAddNutrition(s.db, s.repo, s.ownerId, {
        diaryDate: '2026-09-05',
        mealSlotId: snack.id,
        label: 'Protein Cookie',
        calories: 240,
        protein: 16,
        carbs: 28,
        fat: 8,
        fiberG: 6,
        sugarAlcoholsG: 9,
        requestId: 'req-qa-1',
      });
      expect(entry.source).toBe('QUICK_ADD');
      expect(entry.nutrients.energy_kcal?.value).toBe(240);
      expect(entry.nutrients.fiber?.value).toBe(6);
      expect(entry.nutrients.sugar_alcohols?.value).toBe(9);
      expect(entry.nutrients.sodium).toBeUndefined();
      expect(entry.foodSnapshot?.fiberG).toBe(6);
      expect(entry.foodSnapshot?.sugarAlcoholsG).toBe(9);

      // Idempotent retry
      const retry = await quickAddNutrition(s.db, s.repo, s.ownerId, {
        diaryDate: '2026-09-05',
        mealSlotId: snack.id,
        label: 'Protein Cookie',
        calories: 240,
        protein: 16,
        carbs: 28,
        fat: 8,
        fiberG: 6,
        sugarAlcoholsG: 9,
        requestId: 'req-qa-1',
      });
      expect(retry.id).toBe(entry.id);
      expect(await countSyncOps(s.db, 'food_diary_entries')).toBe(1);

      // Validation rejects negative & non-finite values
      await expect(
        quickAddNutrition(s.db, s.repo, s.ownerId, {
          diaryDate: '2026-09-05',
          calories: -10,
          protein: 10,
          carbs: 10,
          fat: 5,
        }),
      ).rejects.toThrow(new DomainError('INVALID_NUTRIENT'));

      await expect(
        quickAddNutrition(s.db, s.repo, s.ownerId, {
          diaryDate: '2026-09-05',
          calories: 100,
          protein: 10,
          carbs: Number.NaN,
          fat: 5,
        }),
      ).rejects.toThrow(new DomainError('INVALID_NUTRIENT'));
    } finally {
      s.close();
    }
  });
});

describe('multi-day logging, copy meal, copy previous meal, move, and bulk ops (§62-§66)', () => {
  it('logs across dates atomically with full rollback on error and idempotent receipt', async () => {
    const s = await setup();
    try {
      const slots = await ensureDefaultMealSlots(s.db, s.repo, s.ownerId);
      const breakfast = slots[0]!;
      const food = canonicalFoodInput({ name: 'Daily Multivitamin Shake' });

      // Invalid mealSlotId causes atomic rollback (0 entries, 0 sync ops, 0 receipts)
      await expect(
        logFoodAcrossDates(s.db, s.repo, s.ownerId, {
          food,
          dates: ['2026-09-05', '2026-09-06', '2026-09-07'],
          mealSlotId: randomUUID(),
          servings: 1,
          requestId: 'req-multiday-fail',
        }),
      ).rejects.toThrow(new DomainError('MEAL_SLOT_NOT_FOUND'));
      expect(await s.repo.list('food_diary_entries')).toHaveLength(0);
      expect(await countSyncOps(s.db, 'food_diary_entries')).toBe(0);

      // Invalid date in list rejects before creating anything
      await expect(
        logFoodAcrossDates(s.db, s.repo, s.ownerId, {
          food,
          dates: ['2026-09-05', '2026-02-31'],
          mealSlotId: breakfast.id,
          servings: 1,
        }),
      ).rejects.toThrow(new DomainError('INVALID_DATE_RANGE'));
      expect(await s.repo.list('food_diary_entries')).toHaveLength(0);

      // Success across 3 dates
      const created = await logFoodAcrossDates(s.db, s.repo, s.ownerId, {
        food,
        dates: ['2026-09-05', '2026-09-06', '2026-09-07'],
        mealSlotId: breakfast.id,
        servings: 1.5,
        requestId: 'req-multiday-ok',
      });
      expect(created).toHaveLength(3);
      expect(new Set(created.map((entry) => entry.id)).size).toBe(3);
      expect(created.map((entry) => entry.diaryDate)).toEqual([
        '2026-09-05',
        '2026-09-06',
        '2026-09-07',
      ]);

      // Idempotent retry
      const retry = await logFoodAcrossDates(s.db, s.repo, s.ownerId, {
        food,
        dates: ['2026-09-05', '2026-09-06', '2026-09-07'],
        mealSlotId: breakfast.id,
        servings: 1.5,
        requestId: 'req-multiday-ok',
      });
      expect(retry.map((entry) => entry.id)).toEqual(
        created.map((entry) => entry.id),
      );
      expect(await countSyncOps(s.db, 'food_diary_entries')).toBe(3);
    } finally {
      s.close();
    }
  });

  it('copies meals and copies previous meal (yesterday & earlier lookback fallback)', async () => {
    const s = await setup();
    try {
      const slots = await ensureDefaultMealSlots(s.db, s.repo, s.ownerId);
      const breakfast = slots[0]!;
      const lunch = slots[1]!;

      const e1 = await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({ name: 'Eggs' }),
        diaryDate: '2026-09-02',
        mealSlotId: breakfast.id,
        servings: 1,
      });
      await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({ name: 'Toast' }),
        diaryDate: '2026-09-02',
        mealSlotId: breakfast.id,
        servings: 1,
      });

      // Copy specific meal to another date & slot
      const copied = await copyMeal(s.db, s.repo, s.ownerId, {
        sourceDate: '2026-09-02',
        sourceMealSlotId: breakfast.id,
        targetDate: '2026-09-03',
        targetMealSlotId: lunch.id,
        requestId: 'req-copy-meal-1',
      });
      expect(copied).toHaveLength(2);
      expect(copied[0]?.id).not.toBe(e1.id);
      expect(copied[0]?.mealSlotId).toBe(lunch.id);
      expect(copied[0]?.meal).toBe('Lunch');

      // Modifying copied entry never affects original
      await updateDiaryEntry(s.repo, s.ownerId, copied[0]!.id, { servings: 3 });
      const originalAfter = await s.repo.get('food_diary_entries', e1.id);
      expect(originalAfter.servings).toBe(1);

      // Copy previous meal falls back to 2026-09-02 when yesterday (2026-09-04) has no breakfast
      const fallbackCopy = await copyPreviousMeal(s.db, s.repo, s.ownerId, {
        targetDate: '2026-09-05',
        mealSlotId: breakfast.id,
        lookbackDays: 14,
        requestId: 'req-copy-prev-1',
      });
      expect(fallbackCopy.sourceDate).toBe('2026-09-02');
      expect(fallbackCopy.entries).toHaveLength(2);
      expect(
        fallbackCopy.entries.every((e) => e.diaryDate === '2026-09-05'),
      ).toBe(true);

      // Now copying previous meal for 2026-09-06 picks yesterday (2026-09-05)!
      const yesterdayCopy = await copyPreviousMeal(s.db, s.repo, s.ownerId, {
        targetDate: '2026-09-06',
        mealSlotId: breakfast.id,
      });
      expect(yesterdayCopy.sourceDate).toBe('2026-09-05');
      expect(yesterdayCopy.entries).toHaveLength(2);

      // Idempotent retry on copyPreviousMeal
      const prevRetry = await copyPreviousMeal(s.db, s.repo, s.ownerId, {
        targetDate: '2026-09-05',
        mealSlotId: breakfast.id,
        lookbackDays: 14,
        requestId: 'req-copy-prev-1',
      });
      expect(prevRetry.entries.map((e) => e.id)).toEqual(
        fallbackCopy.entries.map((e) => e.id),
      );

      // Nothing found within lookback window
      const emptyPrev = await copyPreviousMeal(s.db, s.repo, s.ownerId, {
        targetDate: '2026-09-05',
        mealSlotId: slots[2]!.id,
      });
      expect(emptyPrev).toEqual({ sourceDate: null, entries: [] });
    } finally {
      s.close();
    }
  });

  it('moves single entry and runs atomic bulk delete/move/copy/duplicate with rollback & idempotency', async () => {
    const s = await setup();
    try {
      const slots = await ensureDefaultMealSlots(s.db, s.repo, s.ownerId);
      const breakfast = slots[0]!;
      const dinner = slots[2]!;

      const a = await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({ name: 'Food A' }),
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        servings: 1,
      });
      const b = await quickLogFood(s.db, s.repo, s.ownerId, {
        food: canonicalFoodInput({ name: 'Food B' }),
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        servings: 1,
      });

      // Single move across slot & date
      const movedA = await moveDiaryEntry(s.repo, s.ownerId, {
        entryId: a.id,
        targetDate: '2026-09-06',
        targetMealSlotId: dinner.id,
      });
      expect(movedA.diaryDate).toBe('2026-09-06');
      expect(movedA.mealSlotId).toBe(dinner.id);
      expect(movedA.meal).toBe('Dinner');

      // Empty selection rejected across all bulk ops
      await expect(
        bulkDeleteEntries(s.db, s.repo, s.ownerId, []),
      ).rejects.toThrow(new DomainError('EMPTY_BULK_SELECTION'));
      await expect(
        bulkMoveEntries(s.db, s.repo, s.ownerId, {
          entryIds: [],
          targetDate: '2026-09-07',
        }),
      ).rejects.toThrow(new DomainError('EMPTY_BULK_SELECTION'));
      await expect(
        bulkCopyEntries(s.db, s.repo, s.ownerId, {
          entryIds: [],
          targetDate: '2026-09-07',
        }),
      ).rejects.toThrow(new DomainError('EMPTY_BULK_SELECTION'));
      await expect(
        bulkDuplicateEntries(s.db, s.repo, s.ownerId, { entryIds: [] }),
      ).rejects.toThrow(new DomainError('EMPTY_BULK_SELECTION'));

      // Atomic rollback: missing ID in bulkDelete leaves valid entry untouched
      await expect(
        bulkDeleteEntries(s.db, s.repo, s.ownerId, [b.id, randomUUID()]),
      ).rejects.toThrow(new DomainError('NOT_FOUND'));
      expect(
        (await s.repo.get('food_diary_entries', b.id)).deletedAt,
      ).toBeNull();

      // Bulk duplicate with idempotency
      const dupes = await bulkDuplicateEntries(s.db, s.repo, s.ownerId, {
        entryIds: [a.id, b.id],
        requestId: 'req-bulk-dup',
      });
      expect(dupes).toHaveLength(2);
      expect(dupes[0]?.diaryDate).toBe('2026-09-06');
      expect(dupes[1]?.diaryDate).toBe('2026-09-05');
      const dupRetry = await bulkDuplicateEntries(s.db, s.repo, s.ownerId, {
        entryIds: [a.id, b.id],
        requestId: 'req-bulk-dup',
      });
      expect(dupRetry.map((e) => e.id)).toEqual(dupes.map((e) => e.id));

      // Bulk copy to 2026-09-08
      const copies = await bulkCopyEntries(s.db, s.repo, s.ownerId, {
        entryIds: [a.id, b.id],
        targetDate: '2026-09-08',
        targetMealSlotId: dinner.id,
        requestId: 'req-bulk-copy',
      });
      expect(copies).toHaveLength(2);
      expect(copies.every((e) => e.diaryDate === '2026-09-08')).toBe(true);
      expect(copies.every((e) => e.mealSlotId === dinner.id)).toBe(true);

      // Bulk move copies to 2026-09-09
      const bulkMoved = await bulkMoveEntries(s.db, s.repo, s.ownerId, {
        entryIds: copies.map((e) => e.id),
        targetDate: '2026-09-09',
        targetMealSlotId: breakfast.id,
        requestId: 'req-bulk-move',
      });
      expect(bulkMoved.every((e) => e.diaryDate === '2026-09-09')).toBe(true);
      expect(bulkMoved.every((e) => e.mealSlotId === breakfast.id)).toBe(true);

      // Bulk delete coalesces onto existing PENDING updates & retries idempotently (no extra sync ops)
      const opsBeforeDelete = await countSyncOps(s.db, 'food_diary_entries');
      const deleted = await bulkDeleteEntries(
        s.db,
        s.repo,
        s.ownerId,
        bulkMoved.map((e) => e.id),
        'req-bulk-del',
      );
      expect(deleted.every((e) => e.deletedAt !== null)).toBe(true);
      expect(await countSyncOps(s.db, 'food_diary_entries')).toBe(
        opsBeforeDelete,
      );
      for (const entry of deleted) {
        const queued = await s.db.first<{ payload: string }>(
          "SELECT payload FROM sync_queue WHERE entity_type = 'food_diary_entries' AND entity_id = ? AND status = 'PENDING' ORDER BY base_revision DESC LIMIT 1",
          [entry.id],
        );
        expect(JSON.parse(queued!.payload).deletedAt).toBeTruthy();
      }

      const deletedRetry = await bulkDeleteEntries(
        s.db,
        s.repo,
        s.ownerId,
        bulkMoved.map((e) => e.id),
        'req-bulk-del',
      );
      expect(deletedRetry.map((e) => e.id)).toEqual(deleted.map((e) => e.id));
      expect(await countSyncOps(s.db, 'food_diary_entries')).toBe(
        opsBeforeDelete,
      );
    } finally {
      s.close();
    }
  });
});

describe('timestamps preference, private food notes, and SQLite reopen persistence (§67-§68)', () => {
  it('manages timestamps toggle, private daily/meal notes CRUD, and persists everything across DB close/reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-nutrition-'));
    const dbPath = join(dir, 'diary.sqlite');
    const ownerId = randomUUID();

    try {
      const s1 = await setup(dbPath, ownerId);
      let breakfastId: string;
      let dailyNoteId: string;
      let mealNoteId: string;
      let entryId: string;

      try {
        const slots = await ensureDefaultMealSlots(s1.db, s1.repo, ownerId);
        breakfastId = slots[0]!.id;

        // Default timestampsEnabled is true
        expect(await getNutritionPrefs(s1.db, ownerId)).toEqual({
          timestampsEnabled: true,
        });
        expect(
          await setNutritionPrefs(s1.db, ownerId, { timestampsEnabled: false }),
        ).toEqual({ timestampsEnabled: false });

        // Create private daily note and per-meal note
        const dailyNote = await saveFoodNote(s1.repo, ownerId, {
          diaryDate: '2026-09-05',
          content: 'Felt energized all morning',
        });
        expect(dailyNote.isPrivate).toBe(true);
        expect(dailyNote.mealSlotId).toBeNull();
        dailyNoteId = dailyNote.id;

        const mealNote = await saveFoodNote(s1.repo, ownerId, {
          diaryDate: '2026-09-05',
          mealSlotId: breakfastId,
          content: 'Extra cinnamon on oats',
        });
        expect(mealNote.isPrivate).toBe(true);
        expect(mealNote.mealSlotId).toBe(breakfastId);
        mealNoteId = mealNote.id;

        // Update daily note
        const updatedDaily = await saveFoodNote(s1.repo, ownerId, {
          id: dailyNote.id,
          diaryDate: '2026-09-05',
          content: 'Felt great all day',
        });
        expect(updatedDaily.revision).toBe(2);
        expect(updatedDaily.isPrivate).toBe(true);

        // Log entry and favorite food
        const logged = await quickLogFood(s1.db, s1.repo, ownerId, {
          food: canonicalFoodInput({
            id: 'oats-persist',
            name: 'Persisted Oats',
          }),
          diaryDate: '2026-09-05',
          mealSlotId: breakfastId,
          servings: 1,
          requestId: 'req-persist-1',
        });
        entryId = logged.id;

        await toggleFavoriteFood(s1.db, ownerId, {
          foodId: 'oats-persist',
          provider: 'INTERNAL',
          name: 'Persisted Oats',
          addedAt: '2026-09-05T12:00:00.000Z',
        });
      } finally {
        s1.close();
      }

      // Reopen database from disk and verify full persistence & outbox integrity
      const s2 = await setup(dbPath, ownerId);
      try {
        // Re-running default seed after reopen is a no-op
        const slotsAfterReopen = await ensureDefaultMealSlots(
          s2.db,
          s2.repo,
          ownerId,
        );
        expect(slotsAfterReopen).toHaveLength(4);
        expect(slotsAfterReopen[0]?.id).toBe(breakfastId);

        const diary = await getDayDiary(s2.db, s2.repo, ownerId, '2026-09-05');
        expect(diary.prefs).toEqual({ timestampsEnabled: false });
        expect(diary.dayTotals.entryCount).toBe(1);
        expect(diary.entriesBySlot[breakfastId]?.[0]?.id).toBe(entryId);
        expect(diary.notes).toHaveLength(2);
        expect(diary.notes.find((n) => n.id === dailyNoteId)?.content).toBe(
          'Felt great all day',
        );
        expect(diary.notes.find((n) => n.id === mealNoteId)?.mealSlotId).toBe(
          breakfastId,
        );

        // Favorites persisted
        expect(
          await isFavoriteFood(s2.db, ownerId, 'internal:oats-persist'),
        ).toBe(true);

        // Idempotency receipt persisted across reopen
        const retryAfterReopen = await quickLogFood(s2.db, s2.repo, ownerId, {
          food: canonicalFoodInput({
            id: 'oats-persist',
            name: 'Persisted Oats',
          }),
          diaryDate: '2026-09-05',
          mealSlotId: breakfastId,
          servings: 1,
          requestId: 'req-persist-1',
        });
        expect(retryAfterReopen.id).toBe(entryId);

        // Delete meal note and confirm soft-delete + sync_queue outbox
        await deleteFoodNote(s2.repo, ownerId, mealNoteId);
        const remainingNotes = await listFoodNotes(
          s2.repo,
          ownerId,
          '2026-09-05',
        );
        expect(remainingNotes.map((n) => n.id)).toEqual([dailyNoteId]);

        expect(await countSyncOps(s2.db, 'meal_slots')).toBe(4);
        expect(await countSyncOps(s2.db, 'food_diary_entries')).toBe(1);
        expect(await countSyncOps(s2.db, 'food_notes')).toBe(4);
      } finally {
        s2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('supports 42-day, 90-day, and up to 366-day calendar ranges in getDateRangeCalendarSummary (P2-24)', async () => {
    const s = await setup();
    try {
      await quickAddNutrition(s.db, s.repo, s.ownerId, {
        diaryDate: '2026-07-15',
        mealName: 'Lunch',
        calories: 650,
        protein: 45,
        carbs: 70,
        fat: 18,
      });

      // 42-day 6-week calendar grid
      const grid42 = await s.nutritionCore.getDateRangeCalendarSummary(
        '2026-06-29',
        '2026-08-09',
      );
      expect(grid42).toHaveLength(42);
      expect(
        grid42.find((d) => d.diaryDate === '2026-07-15')?.calories,
      ).toBeCloseTo(650, 6);

      // 90-day longitudinal range
      const range90 = await getDateRangeCalendarSummary(
        s.repo,
        s.ownerId,
        '2026-06-08',
        '2026-09-05',
      );
      expect(range90).toHaveLength(90);

      // 366-day leap year ceiling allowed; 367 days rejected
      const range366 = await getDateRangeCalendarSummary(
        s.repo,
        s.ownerId,
        '2024-01-01',
        '2024-12-31',
      );
      expect(range366).toHaveLength(366);

      await expect(
        getDateRangeCalendarSummary(
          s.repo,
          s.ownerId,
          '2024-01-01',
          '2025-01-01',
        ),
      ).rejects.toThrow(new DomainError('INVALID_DATE_RANGE'));
    } finally {
      s.close();
    }
  });
});
