import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { EntityRepository } from '../repositories/entities';
import {
  defaultMealSlotKeys,
  type DefaultMealSlotKey,
  type MealSlot,
} from '../types/nutrition';
import { DomainError } from '../utils/errors';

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

export function mealSlotSeedReceiptKey(ownerId: string): string {
  return `meal-slots-seeded:${ownerId}:v1`;
}

/**
 * Idempotently seed the 4 default meal slots (`BREAKFAST`, `LUNCH`, `DINNER`, `SNACKS`).
 * Uses an atomic transaction with a `local_settings` receipt plus active-slot check so
 * concurrent or repeated calls never create duplicates.
 */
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
    const existing = await listLiveMealSlots(repo, tx, true);
    if (receipt) {
      return existing.filter((slot) => !slot.archived);
    }

    const existingKeys = new Set(existing.map((slot) => slot.key));
    let nextPosition =
      Math.max(-1, ...existing.map((slot) => slot.position)) + 1;
    const seededIds: string[] = [];

    for (const [index, key] of defaultMealSlotKeys.entries()) {
      if (existingKeys.has(key)) {
        const match = existing.find((slot) => slot.key === key);
        if (match) seededIds.push(match.id);
        continue;
      }
      const position = existing.length === 0 ? index : nextPosition++;
      const created = await repo.save(
        'meal_slots',
        {
          ...repo.base(),
          key,
          label: defaultLabelForKey(key, locale),
          position,
          isDefault: true,
          archived: false,
          deletedAt: null,
        },
        tx,
      );
      existingKeys.add(key);
      seededIds.push(created.id);
    }

    await tx.run(
      'INSERT OR IGNORE INTO local_settings(key, value) VALUES (?, ?)',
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

/** Create an unlimited custom meal slot with a trimmed non-empty label, unique key, and appended position. */
export async function createMealSlot(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: { label: string; key?: string },
): Promise<MealSlot> {
  assertOwner(repo, ownerId);
  const label = slotLabelSchema.parse(input.label);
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

/** Atomically reorder meal slots according to a valid permutation of active slot IDs. */
export async function reorderMealSlots(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  orderedSlotIds: string[],
): Promise<MealSlot[]> {
  assertOwner(repo, ownerId);
  z.array(z.uuid()).parse(orderedSlotIds);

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
    const isAllLivePermutation = orderedSlotIds.length === allLive.length;
    const isVisiblePermutation =
      orderedSlotIds.length === visibleLive.length &&
      visibleLive.every((slot) => orderedSlotIds.includes(slot.id));

    if (!isAllLivePermutation && !isVisiblePermutation) {
      throw new DomainError('CONFLICT');
    }

    const finalOrder = isAllLivePermutation
      ? orderedSlotIds
      : [
          ...orderedSlotIds,
          ...allLive.filter((slot) => slot.archived).map((slot) => slot.id),
        ];

    for (const [position, slotId] of finalOrder.entries()) {
      const slot = liveById.get(slotId);
      if (!slot) continue;
      if (slot.position !== position) {
        await repo.save('meal_slots', { ...slot, position }, tx);
      }
    }

    return listLiveMealSlots(repo, tx, isAllLivePermutation);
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

/** Soft-delete a meal slot without deleting any historical diary entries referencing it. */
export async function deleteMealSlot(
  repo: EntityRepository,
  ownerId: string,
  slotId: string,
): Promise<MealSlot> {
  assertOwner(repo, ownerId);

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
    return repo.save(
      'meal_slots',
      {
        ...slot,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}
