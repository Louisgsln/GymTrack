import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { localDiaryDate } from '../features/nutrition/calculations';
import { EntityRepository } from '../repositories/entities';
import {
  defaultMealSlotKeys,
  mealSlotSchema,
  type DefaultMealSlotKey,
  type DiaryEntry,
  type MealSlot,
} from '../types/nutrition';
import { DomainError } from '../utils/errors';
import { sha256Hex } from '../utils/sha256';
import { invalidateDailyAggregateTx } from './dailyAggregates';
import { queryEntriesForDate } from './diaryEntries';

const slotLabelSchema = z.string().trim().min(1).max(100);
const slotKeySchema = z.string().trim().min(1).max(80);

const DEFAULT_SLOT_LABELS_EN: Record<DefaultMealSlotKey, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  DINNER: 'Dinner',
  SNACKS: 'Snacks',
};

const DEFAULT_SLOT_LABELS_FR: Record<DefaultMealSlotKey, string> = {
  BREAKFAST: 'Petit-déjeuner',
  LUNCH: 'Déjeuner',
  DINNER: 'Dîner',
  SNACKS: 'Collations',
};

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function defaultLabelForKey(key: DefaultMealSlotKey, locale?: string): string {
  const isFrench = locale?.toLowerCase().startsWith('fr') ?? false;
  return isFrench ? DEFAULT_SLOT_LABELS_FR[key] : DEFAULT_SLOT_LABELS_EN[key];
}

export function mealSlotLabel(
  slot: Pick<MealSlot, 'key' | 'label' | 'isDefault'>,
  locale: 'fr' | 'en',
): string {
  const key = defaultMealSlotKeys.find((candidate) => candidate === slot.key);
  if (
    !slot.isDefault ||
    !key ||
    (slot.label !== DEFAULT_SLOT_LABELS_FR[key] &&
      slot.label !== DEFAULT_SLOT_LABELS_EN[key])
  )
    return slot.label;
  return defaultLabelForKey(key, locale);
}

/** Older entries have no slot ID. A change of display order must not move
 * their foods to a different meal with the same name. */
export function matchLegacyMealSlot(
  slots: readonly MealSlot[],
  meal: string,
): MealSlot | undefined {
  const name = meal.toLowerCase();
  const exact = slots.find((slot) => slot.key.toLowerCase() === name);
  if (exact) return exact;
  return slots
    .filter(
      (slot) =>
        mealSlotLabel(slot, 'fr').toLowerCase() === name ||
        mealSlotLabel(slot, 'en').toLowerCase() === name,
    )
    .sort(
      (a, b) =>
        Number(b.isDefault) - Number(a.isDefault) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    )[0];
}

/** Only the empty meal headings recur. A dated food, even one copied later,
 * stays under its own heading without restarting the daily recurrence. */
export function mealSlotsForDate(
  slots: readonly MealSlot[],
  diaryDate: string,
  entries: readonly DiaryEntry[],
): MealSlot[] {
  const occupied = new Set(entries.map((entry) => entry.mealSlotId));
  return slots.filter((slot) => {
    if (occupied.has(slot.id)) return true;
    if (slot.isDefault) return !slot.hiddenDates?.includes(diaryDate);
    return (
      (!slot.visibleFrom || diaryDate >= slot.visibleFrom) &&
      (!slot.hiddenFrom || diaryDate < slot.hiddenFrom)
    );
  });
}

function sortMealSlots(slots: readonly MealSlot[]): MealSlot[] {
  return [...slots].sort(
    (a, b) =>
      a.position - b.position ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

async function listLiveMealSlots(
  repo: EntityRepository,
  tx: SqlConnection,
  includeArchived: boolean,
): Promise<MealSlot[]> {
  const all = await repo.list('meal_slots', tx);
  return sortMealSlots(
    all.filter(
      (slot) => !slot.deletedAt && (includeArchived || !slot.archived),
    ),
  );
}

async function getLiveMealSlot(
  repo: EntityRepository,
  slotId: string,
  tx: SqlConnection,
): Promise<MealSlot> {
  try {
    const slot = await repo.get('meal_slots', slotId, tx);
    if (slot.deletedAt) throw new DomainError('MEAL_SLOT_NOT_FOUND');
    return slot;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEAL_SLOT_NOT_FOUND');
    }
    throw error;
  }
}

function deriveUniqueSlotKey(
  label: string,
  existingKeys: ReadonlySet<string>,
): string {
  const slug = label
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

  const base = slug.length > 0 ? `CUSTOM_${slug}` : 'CUSTOM_SLOT';
  if (!existingKeys.has(base)) return base;

  let suffix = 2;
  while (suffix < 10_000) {
    const candidate = `${base.slice(0, 72)}_${suffix}`;
    if (!existingKeys.has(candidate)) return candidate;
    suffix += 1;
  }
  return `CUSTOM_${Date.now()}`;
}

export function deterministicDefaultMealSlotId(
  ownerId: string,
  key: DefaultMealSlotKey,
): string {
  const hex = sha256Hex(
    `gymtrack:uuidv5:meal_slot:${ownerId.trim().toLowerCase()}:${key}`,
  );
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function mealSlotSeedReceiptKey(ownerId: string): string {
  return `meal-slots-seeded:${ownerId}:v2`;
}

function hasDailyMeals(slots: readonly MealSlot[]): boolean {
  return defaultMealSlotKeys.every((key) =>
    slots.some((slot) => slot.key === key && !slot.archived && !slot.deletedAt),
  );
}

/** A sync or account import can change the slots after startup. Check the
 * underlying list before applying one-day removals, never each individual date. */
export async function listDiaryMealSlots(
  repo: EntityRepository,
  ownerId: string,
): Promise<MealSlot[]> {
  const slots = await listMealSlots(repo, ownerId);
  return hasDailyMeals(slots)
    ? slots
    : ensureDefaultMealSlots(repo.db, repo, ownerId);
}

// A partially restored database may still have the original sync operation.
// Reuse its last revision instead of queueing a second creation for the same ID.
async function recoverQueuedDefault(
  tx: SqlConnection,
  ownerId: string,
  id: string,
  key: DefaultMealSlotKey,
): Promise<MealSlot | undefined> {
  const row = await tx.first<{ payload: string }>(
    `SELECT payload FROM sync_queue
     WHERE owner_id = ? AND entity_type = 'meal_slots' AND entity_id = ?
     ORDER BY base_revision DESC LIMIT 1`,
    [ownerId, id],
  );
  if (!row) return;
  const slot = mealSlotSchema.parse(JSON.parse(row.payload));
  if (
    slot.id !== id ||
    slot.ownerId !== ownerId ||
    slot.key !== key ||
    !slot.isDefault
  )
    throw new DomainError('CONFLICT');
  await tx.run(
    'INSERT INTO meal_slots(id, owner_id, revision, payload, updated_at) VALUES (?,?,?,?,?)',
    [id, ownerId, slot.revision, row.payload, slot.updatedAt],
  );
  return slot;
}

/** Repair missing daily meals atomically. Keep existing IDs, even when a
 * migrated account used a different ID for the same default meal. */
export async function ensureDefaultMealSlots(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  locale?: string,
): Promise<MealSlot[]> {
  assertOwner(repo, ownerId);
  const receiptKey = mealSlotSeedReceiptKey(ownerId);

  return db.transaction(async (tx) => {
    const receipt = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key = ?',
      [receiptKey],
    );
    const allSlots = await repo.list('meal_slots', tx);
    const existing = sortMealSlots(allSlots.filter((slot) => !slot.deletedAt));
    if (receipt && hasDailyMeals(existing)) {
      return existing.filter((slot) => !slot.archived);
    }

    const positions = new Set(existing.map((slot) => slot.position));
    const seededIds: string[] = [];

    for (const [index, key] of defaultMealSlotKeys.entries()) {
      const current = existing.find((slot) => slot.key === key);
      if (current && (!current.archived || !current.isDefault)) {
        seededIds.push(current.id);
        continue;
      }

      const deterministicId = deterministicDefaultMealSlotId(ownerId, key);
      const previous =
        current ??
        allSlots.find(
          (slot) => slot.id === deterministicId && slot.isDefault,
        ) ??
        allSlots.find((slot) => slot.key === key && slot.isDefault) ??
        (receipt
          ? await recoverQueuedDefault(tx, ownerId, deterministicId, key)
          : undefined);
      if (previous) {
        positions.add(previous.position);
        seededIds.push(previous.id);
        if (!previous.archived && !previous.deletedAt) continue;
        const hiddenDates = new Set(previous.hiddenDates);
        // Old clients removed the entire slot. Preserve the removal on its
        // original day only, without touching any of its diary entries.
        if (previous.deletedAt) {
          hiddenDates.add(localDiaryDate(new Date(previous.deletedAt)));
        }
        await repo.save(
          'meal_slots',
          {
            ...previous,
            archived: false,
            deletedAt: null,
            ...(hiddenDates.size && { hiddenDates: [...hiddenDates].sort() }),
          },
          tx,
        );
        continue;
      }

      const position = positions.has(index)
        ? Math.max(...positions) + 1
        : index;
      positions.add(position);
      const created = await repo.save(
        'meal_slots',
        {
          ...repo.base(),
          id: deterministicId,
          key,
          label: defaultLabelForKey(key, locale),
          position,
          isDefault: true,
          archived: false,
          deletedAt: null,
        },
        tx,
      );
      seededIds.push(created.id);
    }

    await tx.run(
      'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [
        receiptKey,
        JSON.stringify({
          seededAt: repo.runtime.now(),
          slotIds: seededIds,
        }),
      ],
    );

    return listLiveMealSlots(repo, tx, false);
  });
}

/** List meal slots ordered by `position`. Excludes soft-deleted slots and, by default, archived slots. */
export async function listMealSlots(
  repo: EntityRepository,
  ownerId: string,
  options: { includeArchived?: boolean } = {},
): Promise<MealSlot[]> {
  assertOwner(repo, ownerId);
  return listLiveMealSlots(repo, repo.db, options.includeArchived ?? false);
}

export interface CreateMealSlotInput {
  label: string;
  key?: string;
  diaryDate?: string;
}

/** Custom meals created in the diary recur starting on the selected date. */
export async function createMealSlot(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateMealSlotInput,
): Promise<MealSlot> {
  assertOwner(repo, ownerId);
  const label = slotLabelSchema.parse(input.label);
  if (input.diaryDate !== undefined) z.iso.date().parse(input.diaryDate);
  const explicitKey =
    input.key !== undefined ? slotKeySchema.parse(input.key) : undefined;

  return db.transaction(async (tx) => {
    const existing = await listLiveMealSlots(repo, tx, true);
    const existingKeys = new Set(existing.map((slot) => slot.key));

    let key: string;
    if (explicitKey !== undefined) {
      if (existingKeys.has(explicitKey)) {
        throw new DomainError('MEAL_SLOT_DUPLICATE');
      }
      key = explicitKey;
    } else {
      key = deriveUniqueSlotKey(label, existingKeys);
    }

    const position = Math.max(-1, ...existing.map((slot) => slot.position)) + 1;

    return repo.save(
      'meal_slots',
      {
        ...repo.base(),
        key,
        label,
        position,
        isDefault: false,
        ...(input.diaryDate && { visibleFrom: input.diaryDate }),
        archived: false,
        deletedAt: null,
      },
      tx,
    );
  });
}

/** Rename an active (non-deleted) meal slot. */
export async function renameMealSlot(
  repo: EntityRepository,
  ownerId: string,
  slotId: string,
  label: string,
): Promise<MealSlot> {
  assertOwner(repo, ownerId);
  const trimmedLabel = slotLabelSchema.parse(label);

  return repo.db.transaction(async (tx) => {
    const slot = await getLiveMealSlot(repo, slotId, tx);
    return repo.save(
      'meal_slots',
      {
        ...slot,
        label: trimmedLabel,
      },
      tx,
    );
  });
}

/** Reorder the visible headings without shifting a meal hidden on this date. */
export async function reorderMealSlots(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  orderedSlotIds: string[],
  diaryDate?: string,
): Promise<MealSlot[]> {
  assertOwner(repo, ownerId);
  z.array(z.uuid()).parse(orderedSlotIds);
  if (diaryDate !== undefined) z.iso.date().parse(diaryDate);

  if (new Set(orderedSlotIds).size !== orderedSlotIds.length) {
    throw new DomainError('MEAL_SLOT_DUPLICATE');
  }

  return db.transaction(async (tx) => {
    const allLive = await listLiveMealSlots(repo, tx, true);
    const liveById = new Map(allLive.map((slot) => [slot.id, slot]));

    for (const slotId of orderedSlotIds) {
      if (!liveById.has(slotId)) {
        throw new DomainError('MEAL_SLOT_NOT_FOUND');
      }
    }

    const visibleLive = allLive.filter((slot) => !slot.archived);
    const includeArchived =
      diaryDate === undefined && orderedSlotIds.length === allLive.length;
    const visible = diaryDate
      ? mealSlotsForDate(
          visibleLive,
          diaryDate,
          await queryEntriesForDate(repo, diaryDate, tx),
        )
      : includeArchived
        ? allLive
        : visibleLive;
    const visibleIds = new Set(visible.map((slot) => slot.id));
    if (
      orderedSlotIds.length !== visibleIds.size ||
      orderedSlotIds.some((id) => !visibleIds.has(id))
    ) {
      throw new DomainError('CONFLICT');
    }

    let next = 0;
    const finalOrder = allLive.map((slot) =>
      visibleIds.has(slot.id) ? orderedSlotIds[next++]! : slot.id,
    );

    for (const [position, slotId] of finalOrder.entries()) {
      const slot = liveById.get(slotId);
      if (!slot) continue;
      if (slot.position !== position) {
        await repo.save('meal_slots', { ...slot, position }, tx);
      }
    }

    const updated = await listLiveMealSlots(repo, tx, includeArchived);
    return updated.filter((slot) => visibleIds.has(slot.id));
  });
}

/** Archive a meal slot without deleting or altering any historical diary entries referencing it. */
export async function archiveMealSlot(
  repo: EntityRepository,
  ownerId: string,
  slotId: string,
): Promise<MealSlot> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const slot = await getLiveMealSlot(repo, slotId, tx);
    if (slot.archived) return slot;
    return repo.save(
      'meal_slots',
      {
        ...slot,
        archived: true,
      },
      tx,
    );
  });
}

export interface MealContents {
  diaryDate: string;
  entryIds: readonly string[];
}

/** With a diary date remove only the confirmed foods and adjust recurrence.
 * The undated management operation still retires a slot globally. */
export async function deleteMealSlot(
  repo: EntityRepository,
  ownerId: string,
  slotId: string,
  contents?: MealContents,
): Promise<MealSlot> {
  assertOwner(repo, ownerId);
  if (contents) z.iso.date().parse(contents.diaryDate);

  return repo.db.transaction(async (tx) => {
    let slot: MealSlot;
    try {
      slot = await repo.get('meal_slots', slotId, tx);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('MEAL_SLOT_NOT_FOUND');
      }
      throw error;
    }
    if (slot.deletedAt) return slot;
    const deletedAt = repo.runtime.now();
    if (contents) {
      let activeSlots: MealSlot[] | undefined;
      let deletedAnyEntry = false;
      for (const id of new Set(contents.entryIds)) {
        const entry = await repo.get('food_diary_entries', id, tx);
        if (entry.deletedAt) continue;
        // An edit or sync may have moved a food while the confirmation was open.
        if (entry.diaryDate !== contents.diaryDate)
          throw new DomainError('CONFLICT');
        let currentSlotId = entry.mealSlotId;
        if (!currentSlotId) {
          activeSlots ??= mealSlotsForDate(
            await listLiveMealSlots(repo, tx, false),
            contents.diaryDate,
            await queryEntriesForDate(repo, contents.diaryDate, tx),
          );
          currentSlotId = matchLegacyMealSlot(activeSlots, entry.meal)?.id;
        }
        if (currentSlotId !== slotId) throw new DomainError('CONFLICT');
        await repo.save('food_diary_entries', { ...entry, deletedAt }, tx);
        deletedAnyEntry = true;
      }
      if (deletedAnyEntry) {
        await invalidateDailyAggregateTx(tx, repo.ownerId, contents.diaryDate);
      }
      const { diaryDate } = contents;
      if (slot.isDefault) {
        const hidden = slot.hiddenDates ?? [];
        if (hidden.includes(diaryDate)) return slot;
        return repo.save(
          'meal_slots',
          {
            ...slot,
            hiddenDates: [...hidden, diaryDate].sort(),
          },
          tx,
        );
      }
      // A one-off food outside the recurring interval must not move its bounds.
      if (
        (slot.visibleFrom && diaryDate < slot.visibleFrom) ||
        (slot.hiddenFrom && diaryDate >= slot.hiddenFrom)
      )
        return slot;
      return repo.save('meal_slots', { ...slot, hiddenFrom: diaryDate }, tx);
    }
    return repo.save(
      'meal_slots',
      {
        ...slot,
        deletedAt,
      },
      tx,
    );
  });
}
