import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  assertValidDiaryDate,
  buildFoodSnapshot,
  cloneNutrients,
} from '../features/nutrition/diaryOperations';
import type { EntityRepository } from '../repositories/entities';
import { waterLogSchema, type WaterLog } from '../types/healthProgress';
import {
  diaryEntrySchema,
  type DiaryEntry,
  type FoodProviderId,
  type FoodQualityLabel,
  type MealSlot,
  type Nutrients,
} from '../types/nutrition';
import {
  blockSchema,
  diarySharePermissionSchema,
  diaryShareScopeSchema,
  shareLinkSchema,
  type DiarySharePermission,
  type DiaryShareScope,
  type ShareLink,
} from '../types/social';
import { DomainError } from '../utils/errors';

// ---------------------------------------------------------------------------
// Pure FIPS 180-4 SHA-256 Implementation (Runtime-Universal, Synchronous)
// ---------------------------------------------------------------------------

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c,
  0x1f83d9ab, 0x5be0cd19,
]);

function rotr32(value: number, bits: number): number {
  return (value >>> bits) | (value << (32 - bits));
}

function encodeUtf8(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    let codePoint = text.charCodeAt(i);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
        i += 1;
      }
    }
    if (codePoint < 0x80) {
      bytes.push(codePoint);
    } else if (codePoint < 0x800) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      bytes.push(
        0xe0 | (codePoint >> 12),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    } else {
      bytes.push(
        0xf0 | (codePoint >> 18),
        0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f),
        0x80 | (codePoint & 0x3f),
      );
    }
  }
  return Uint8Array.from(bytes);
}

function sha256Hex(input: string): string {
  const data = encodeUtf8(input);
  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;

  const view = new DataView(padded.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const hash = new Uint32Array(SHA256_INIT);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const w15 = w[i - 15] ?? 0;
      const w2 = w[i - 2] ?? 0;
      const w16 = w[i - 16] ?? 0;
      const w7 = w[i - 7] ?? 0;
      const s0 = rotr32(w15, 7) ^ rotr32(w15, 18) ^ (w15 >>> 3);
      const s1 = rotr32(w2, 17) ^ rotr32(w2, 19) ^ (w2 >>> 10);
      w[i] = (w16 + s0 + w7 + s1) >>> 0;
    }

    let a = hash[0] ?? 0;
    let b = hash[1] ?? 0;
    let c = hash[2] ?? 0;
    let d = hash[3] ?? 0;
    let e = hash[4] ?? 0;
    let f = hash[5] ?? 0;
    let g = hash[6] ?? 0;
    let h = hash[7] ?? 0;

    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + (SHA256_K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = ((hash[0] ?? 0) + a) >>> 0;
    hash[1] = ((hash[1] ?? 0) + b) >>> 0;
    hash[2] = ((hash[2] ?? 0) + c) >>> 0;
    hash[3] = ((hash[3] ?? 0) + d) >>> 0;
    hash[4] = ((hash[4] ?? 0) + e) >>> 0;
    hash[5] = ((hash[5] ?? 0) + f) >>> 0;
    hash[6] = ((hash[6] ?? 0) + g) >>> 0;
    hash[7] = ((hash[7] ?? 0) + h) >>> 0;
  }

  let hex = '';
  for (let i = 0; i < 8; i += 1) {
    hex += (hash[i] ?? 0).toString(16).padStart(8, '0');
  }
  return hex;
}

/**
 * Deterministic SHA-256 hex digest for share tokens (§141).
 * Raw tokens are NEVER persisted in SQLite or Supabase; only `tokenHash` is stored.
 */
export function hashShareToken(rawToken: string): string {
  const trimmed = rawToken.trim();
  if (trimmed.length < 1) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  return sha256Hex(trimmed);
}

/** Generate a high-entropy share token for one-time return to the link creator. */
export function generateShareToken(idFactory?: () => string): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(24);
    cryptoObj.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
      '',
    );
    return `gt_share_${hex}`;
  }
  const partA = (idFactory ? idFactory() : `${Date.now()}`).replace(/-/g, '');
  const partB = (idFactory ? idFactory() : `${Math.random()}`).replace(
    /-/g,
    '',
  );
  return `gt_share_${partA}${partB}`;
}

// ---------------------------------------------------------------------------
// Validation & Types (§140–§142)
// ---------------------------------------------------------------------------

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();
const requestIdSchema = z.string().trim().min(1).max(160);
const mealNameSchema = z.string().trim().min(1).max(100);
const labelSchema = z.string().trim().min(1).max(120);

const friendCopyReceiptSchema = z.object({
  kind: z.literal('friend_copy'),
  entryIds: z.array(z.uuid()),
});

const CALORIE_NUTRIENT_KEYS = new Set<string>(['energy_kcal', 'energy_kj']);
const MACRO_NUTRIENT_KEYS = new Set<string>([
  'protein',
  'carbohydrates',
  'fat',
  'fiber',
  'sugars',
  'added_sugars',
  'saturated_fat',
  'monounsaturated_fat',
  'polyunsaturated_fat',
  'trans_fat',
  'sugar_alcohols',
]);

export interface CreateDiarySharePermissionInput {
  scope?: DiaryShareScope;
  viewerId?: string | null;
  shareCalories?: boolean;
  shareMacros?: boolean;
  shareFoods?: boolean;
  shareWater?: boolean;
  /** Strictly locked to `false`; passing `true` throws `SOCIAL_PRIVACY_DENIED`. */
  shareNotes?: boolean;
  /** Strictly locked to `false`; passing `true` throws `SOCIAL_PRIVACY_DENIED`. */
  shareMedication?: boolean;
}

export interface CreateDiaryShareLinkInput {
  permissionId: string;
  label?: string;
  expiresAt?: string | null;
  rawToken?: string;
}

export interface CreatedDiaryShareLink {
  link: ShareLink;
  rawToken: string;
}

export interface SharedMacroTotals {
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
}

export interface SharedDiaryFoodItem {
  id: string;
  meal: string;
  mealSlotId: string | null;
  name: string;
  foodBrand: string | null;
  grams: number | null;
  servings: number | null;
  servingId: string | null;
  servingDescription: string | null;
  source: 'QUICK_ADD' | 'CUSTOM' | 'PROVIDER';
  foodId: string | null;
  foodProvider: FoodProviderId | null;
  foodExternalId: string | null;
  foodQualityLabel: FoodQualityLabel | null;
  foodBarcode: string | null;
  calories?: number;
  macros?: SharedMacroTotals;
  nutrients: Nutrients;
}

export interface SharedDiaryMealGroup {
  meal: string;
  mealSlotId: string | null;
  entries: SharedDiaryFoodItem[];
  calories?: number;
  macros?: SharedMacroTotals;
}

export interface SharedDiaryView {
  ownerId: string;
  diaryDate: string;
  scope: DiaryShareScope;
  permissionId: string;
  accessLinkId: string | null;
  sharedFields: {
    calories: boolean;
    macros: boolean;
    foods: boolean;
    water: boolean;
    notes: false;
    medication: false;
  };
  totalCalories?: number;
  macros?: SharedMacroTotals;
  waterMl?: number;
  entries?: SharedDiaryFoodItem[];
  meals?: SharedDiaryMealGroup[];
}

export interface ViewSharedDiaryInput {
  ownerRepo: EntityRepository;
  viewerId: string;
  diaryDate: string;
  isFriend: boolean;
  isBlocked: boolean;
  rawToken?: string;
  nowIso?: string;
}

export interface CopyFriendMealInput {
  sharedEntries: readonly SharedDiaryFoodItem[];
  targetDate: string;
  targetMealSlotId?: string | null;
  targetMealName?: string;
  requestId?: string;
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

export function friendCopyReceiptKey(
  viewerId: string,
  requestId: string,
): string {
  const validId = requestIdSchema.parse(requestId);
  return `friend-copy:${viewerId}:${validId}`;
}

async function readSetting(
  tx: SqlConnection,
  key: string,
): Promise<string | null> {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key],
  );
  return row ? row.value : null;
}

async function upsertSetting(
  tx: SqlConnection,
  key: string,
  value: string,
): Promise<void> {
  await tx.run(
    'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

function roundNutrient(value: number): number {
  return Math.round(value * 100) / 100;
}

function extractEntryCalories(entry: DiaryEntry): number {
  const kcal = entry.nutrients.energy_kcal?.value;
  if (kcal !== undefined && Number.isFinite(kcal)) {
    return kcal;
  }
  const snapKcal = entry.foodSnapshot?.calories;
  if (snapKcal !== undefined && Number.isFinite(snapKcal)) {
    return snapKcal;
  }
  return 0;
}

function extractEntryMacros(entry: DiaryEntry): SharedMacroTotals {
  const proteinG =
    entry.nutrients.protein?.value ?? entry.foodSnapshot?.protein ?? 0;
  const carbsG =
    entry.nutrients.carbohydrates?.value ?? entry.foodSnapshot?.carbs ?? 0;
  const fatG = entry.nutrients.fat?.value ?? entry.foodSnapshot?.fat ?? 0;
  const fiberVal = entry.nutrients.fiber?.value ?? entry.foodSnapshot?.fiberG;

  return {
    proteinG: roundNutrient(proteinG),
    carbsG: roundNutrient(carbsG),
    fatG: roundNutrient(fatG),
    ...(fiberVal !== undefined ? { fiberG: roundNutrient(fiberVal) } : {}),
  };
}

function projectEntryNutrients(
  nutrients: Nutrients,
  shareCalories: boolean,
  shareMacros: boolean,
): Nutrients {
  const projected: Nutrients = {};
  for (const [key, amount] of Object.entries(nutrients)) {
    if (CALORIE_NUTRIENT_KEYS.has(key)) {
      if (shareCalories) {
        projected[key] = { value: amount.value, unit: amount.unit };
      }
      continue;
    }
    if (MACRO_NUTRIENT_KEYS.has(key)) {
      if (shareMacros) {
        projected[key] = { value: amount.value, unit: amount.unit };
      }
      continue;
    }
    if (shareMacros) {
      projected[key] = { value: amount.value, unit: amount.unit };
    }
  }
  return projected;
}

async function hasPersistedBlockBetween(
  ownerRepo: EntityRepository,
  viewerId: string,
): Promise<boolean> {
  const rows = await ownerRepo.db.all<{ payload: string }>(
    'SELECT payload FROM blocks WHERE owner_id = ?',
    [ownerRepo.ownerId],
  );
  for (const row of rows) {
    const parsed = blockSchema.safeParse(JSON.parse(row.payload));
    if (!parsed.success || parsed.data.deletedAt) continue;
    const { blockerId, blockedId } = parsed.data;
    if (
      (blockerId === ownerRepo.ownerId && blockedId === viewerId) ||
      (blockerId === viewerId && blockedId === ownerRepo.ownerId)
    ) {
      return true;
    }
  }
  return false;
}

async function queryLiveDiaryEntriesForDate(
  repo: EntityRepository,
  diaryDate: string,
): Promise<DiaryEntry[]> {
  const rows = await repo.db.all<{ payload: string }>(
    'SELECT payload FROM food_diary_entries WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => diaryEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
}

async function queryLiveWaterLogsForDate(
  repo: EntityRepository,
  diaryDate: string,
): Promise<WaterLog[]> {
  const rows = await repo.db.all<{ payload: string }>(
    'SELECT payload FROM water_logs WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => waterLogSchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
}

async function resolveActiveMealSlot(
  repo: EntityRepository,
  slotId: string | null | undefined,
  tx: SqlConnection,
): Promise<MealSlot | null> {
  if (!slotId) return null;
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

// ---------------------------------------------------------------------------
// Permission Management (§140–§141)
// ---------------------------------------------------------------------------

/**
 * Create a granular nutrition diary sharing permission (§140–§141).
 * Defaults to `PRIVATE` with all fields disabled.
 * ALWAYS forces `shareNotes: false` & `shareMedication: false` — passing `true` throws `SOCIAL_PRIVACY_DENIED`.
 */
export async function createDiarySharePermission(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateDiarySharePermissionInput = {},
): Promise<DiarySharePermission> {
  assertOwner(repo, ownerId);

  if (input.shareNotes === true || input.shareMedication === true) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }

  const scope = diaryShareScopeSchema.parse(input.scope ?? 'PRIVATE');

  let viewerId: string | null = null;
  if (input.viewerId !== undefined && input.viewerId !== null) {
    const parsedViewer = uuidSchema.safeParse(input.viewerId);
    if (!parsedViewer.success) {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }
    if (parsedViewer.data === ownerId) {
      throw new DomainError('SELF_ACTION_NOT_ALLOWED');
    }
    viewerId = parsedViewer.data;
  }

  const isPrivate = scope === 'PRIVATE';

  return db.transaction(async (tx) => {
    const candidate: DiarySharePermission = {
      ...repo.base(),
      viewerId,
      scope,
      shareCalories: isPrivate ? false : Boolean(input.shareCalories),
      shareMacros: isPrivate ? false : Boolean(input.shareMacros),
      shareFoods: isPrivate ? false : Boolean(input.shareFoods),
      shareWater: isPrivate ? false : Boolean(input.shareWater),
      shareNotes: false,
      shareMedication: false,
      revokedAt: null,
      deletedAt: null,
    };

    const parsed = diarySharePermissionSchema.parse(candidate);
    return repo.save('diary_share_permissions', parsed, tx);
  });
}

/**
 * Revoke a diary sharing permission and cascade-revoke any active share links tied to it (§141).
 */
export async function revokeDiarySharePermission(
  repo: EntityRepository,
  ownerId: string,
  permissionId: string,
): Promise<DiarySharePermission> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const existing = await repo.get(
      'diary_share_permissions',
      permissionId,
      tx,
    );
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }

    const revokedAt = existing.revokedAt ?? repo.runtime.now();
    const updated = existing.revokedAt
      ? existing
      : await repo.save(
          'diary_share_permissions',
          {
            ...existing,
            revokedAt,
          },
          tx,
        );

    const links = await repo.list('share_links', tx);
    for (const link of links) {
      if (
        !link.deletedAt &&
        !link.revokedAt &&
        link.permissionId === permissionId
      ) {
        await repo.save(
          'share_links',
          {
            ...link,
            revokedAt,
          },
          tx,
        );
      }
    }

    return updated;
  });
}

/** List non-deleted diary sharing permissions for `ownerId`. */
export async function listDiarySharePermissions(
  repo: EntityRepository,
  ownerId: string,
  options?: { activeOnly?: boolean },
): Promise<DiarySharePermission[]> {
  assertOwner(repo, ownerId);
  const all = await repo.list('diary_share_permissions');
  return all.filter((permission) => {
    if (permission.deletedAt) return false;
    if (options?.activeOnly && permission.revokedAt) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Revocable Hashed Share Links (§141)
// ---------------------------------------------------------------------------

/**
 * Mint a revocable diary share link storing ONLY `tokenHash` in `share_links` (§141).
 * The raw token is returned once to the caller and never persisted.
 */
export async function createDiaryShareLink(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateDiaryShareLinkInput,
): Promise<CreatedDiaryShareLink> {
  assertOwner(repo, ownerId);

  let label: string | undefined;
  if (input.label !== undefined && input.label.trim().length > 0) {
    label = labelSchema.parse(input.label);
  }

  let expiresAt: string | null = null;
  if (input.expiresAt !== undefined && input.expiresAt !== null) {
    const parsedExpiry = isoDatetimeSchema.safeParse(input.expiresAt);
    if (!parsedExpiry.success) {
      throw new DomainError('SHARE_LINK_EXPIRED');
    }
    expiresAt = parsedExpiry.data;
  }

  return db.transaction(async (tx) => {
    const permission = await repo.get(
      'diary_share_permissions',
      input.permissionId,
      tx,
    );
    if (permission.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    if (permission.revokedAt) {
      throw new DomainError('DIARY_SHARE_REVOKED');
    }
    if (permission.scope === 'PRIVATE') {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }

    const now = repo.runtime.now();
    if (expiresAt !== null && expiresAt <= now) {
      throw new DomainError('SHARE_LINK_EXPIRED');
    }

    const rawToken =
      input.rawToken !== undefined && input.rawToken.trim().length > 0
        ? input.rawToken.trim()
        : generateShareToken(repo.runtime.id);
    const tokenHash = hashShareToken(rawToken);

    const candidate: ShareLink = {
      ...repo.base(),
      permissionId: permission.id,
      tokenHash,
      ...(label !== undefined ? { label } : {}),
      expiresAt,
      revokedAt: null,
      accessCount: 0,
      deletedAt: null,
    };

    const parsed = shareLinkSchema.parse(candidate);
    const saved = await repo.save('share_links', parsed, tx);
    return { link: saved, rawToken };
  });
}

/** Revoke a diary share link immediately so future lookups throw `DIARY_SHARE_REVOKED`. */
export async function revokeDiaryShareLink(
  repo: EntityRepository,
  ownerId: string,
  linkId: string,
): Promise<ShareLink> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const existing = await repo.get('share_links', linkId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    if (existing.revokedAt) {
      return existing;
    }
    return repo.save(
      'share_links',
      {
        ...existing,
        revokedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/** List non-deleted diary share links for `ownerId`. */
export async function listDiaryShareLinks(
  repo: EntityRepository,
  ownerId: string,
  options?: { permissionId?: string; activeOnly?: boolean },
): Promise<ShareLink[]> {
  assertOwner(repo, ownerId);
  const all = await repo.list('share_links');
  return all.filter((link) => {
    if (link.deletedAt) return false;
    if (options?.permissionId && link.permissionId !== options.permissionId) {
      return false;
    }
    if (options?.activeOnly && link.revokedAt) return false;
    return true;
  });
}

// ---------------------------------------------------------------------------
// Privacy-Enforced Shared Diary Projection (§140–§141)
// ---------------------------------------------------------------------------

function matchesDirectAccess(
  permission: DiarySharePermission,
  viewerId: string,
  isFriend: boolean,
): boolean {
  if (permission.scope === 'PRIVATE' || permission.scope === 'ACCESS_LINK') {
    return false;
  }
  if (permission.viewerId !== null && permission.viewerId !== undefined) {
    if (permission.viewerId !== viewerId) return false;
    if (permission.scope === 'FRIENDS' && !isFriend) return false;
    return true;
  }
  if (permission.scope === 'PUBLIC') {
    return true;
  }
  if (permission.scope === 'FRIENDS') {
    return isFriend;
  }
  return false;
}

/**
 * View an owner's shared nutrition diary for `diaryDate` (§140–§141).
 *
 * Security invariants:
 * - Immediately throws `USER_BLOCKED` if viewer/owner is blocked.
 * - Throws `SOCIAL_PRIVACY_DENIED` if diary is `PRIVATE` or viewer is unauthorized.
 * - Throws `DIARY_SHARE_REVOKED` if the matched permission or share link was revoked.
 * - Throws `SHARE_LINK_EXPIRED` if the share link is past `expiresAt`.
 * - Projects ONLY permitted fields (`shareCalories`, `shareMacros`, `shareFoods`, `shareWater`).
 * - STRICTLY STRIPS `note`, `food_notes`, `optional_medication_logs`, and body `weight`.
 */
export async function viewSharedDiary(
  input: ViewSharedDiaryInput,
): Promise<SharedDiaryView> {
  const { ownerRepo, viewerId, diaryDate, isFriend, isBlocked, rawToken } =
    input;
  assertValidDiaryDate(diaryDate);

  if (isBlocked || (await hasPersistedBlockBetween(ownerRepo, viewerId))) {
    throw new DomainError('USER_BLOCKED');
  }

  const nowIso = input.nowIso ?? ownerRepo.runtime.now();
  const permissions = (await ownerRepo.list('diary_share_permissions')).filter(
    (p) => !p.deletedAt,
  );

  let resolvedPermission: DiarySharePermission | null = null;
  let accessLinkId: string | null = null;

  if (rawToken !== undefined) {
    const tokenHash = hashShareToken(rawToken);
    const links = (await ownerRepo.list('share_links')).filter(
      (link) => !link.deletedAt,
    );
    const matchedLink = links.find((link) => link.tokenHash === tokenHash);
    if (!matchedLink) {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }
    if (matchedLink.revokedAt) {
      throw new DomainError('DIARY_SHARE_REVOKED');
    }
    if (matchedLink.expiresAt && matchedLink.expiresAt <= nowIso) {
      throw new DomainError('SHARE_LINK_EXPIRED');
    }

    const linkedPermission = permissions.find(
      (p) => p.id === matchedLink.permissionId,
    );
    if (!linkedPermission) {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }
    if (linkedPermission.revokedAt) {
      throw new DomainError('DIARY_SHARE_REVOKED');
    }
    if (linkedPermission.scope === 'PRIVATE') {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }
    if (
      linkedPermission.viewerId !== null &&
      linkedPermission.viewerId !== undefined &&
      linkedPermission.viewerId !== viewerId
    ) {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }

    await ownerRepo.db.transaction(async (tx) => {
      const currentLink = await ownerRepo.get(
        'share_links',
        matchedLink.id,
        tx,
      );
      if (currentLink.revokedAt) {
        throw new DomainError('DIARY_SHARE_REVOKED');
      }
      await ownerRepo.save(
        'share_links',
        {
          ...currentLink,
          accessCount: currentLink.accessCount + 1,
        },
        tx,
      );
    });

    resolvedPermission = linkedPermission;
    accessLinkId = matchedLink.id;
  } else {
    const matching = permissions.filter((p) =>
      matchesDirectAccess(p, viewerId, isFriend),
    );
    const activeMatching = matching.filter((p) => !p.revokedAt);

    if (activeMatching.length === 0) {
      if (matching.some((p) => Boolean(p.revokedAt))) {
        throw new DomainError('DIARY_SHARE_REVOKED');
      }
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }

    activeMatching.sort((a, b) => {
      const aSpecific = a.viewerId === viewerId ? 1 : 0;
      const bSpecific = b.viewerId === viewerId ? 1 : 0;
      if (aSpecific !== bSpecific) return bSpecific - aSpecific;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    resolvedPermission = activeMatching[0] ?? null;
  }

  if (!resolvedPermission || resolvedPermission.scope === 'PRIVATE') {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }
  if (
    resolvedPermission.shareNotes !== false ||
    resolvedPermission.shareMedication !== false
  ) {
    throw new DomainError('SOCIAL_PRIVACY_DENIED');
  }

  const { shareCalories, shareMacros, shareFoods, shareWater } =
    resolvedPermission;

  const needDiaryEntries = shareCalories || shareMacros || shareFoods;
  const diaryEntries = needDiaryEntries
    ? await queryLiveDiaryEntriesForDate(ownerRepo, diaryDate)
    : [];

  let totalCalories: number | undefined;
  if (shareCalories) {
    totalCalories = roundNutrient(
      diaryEntries.reduce((sum, entry) => sum + extractEntryCalories(entry), 0),
    );
  }

  let macros: SharedMacroTotals | undefined;
  if (shareMacros) {
    let proteinG = 0;
    let carbsG = 0;
    let fatG = 0;
    let fiberG = 0;
    let hasFiber = false;

    for (const entry of diaryEntries) {
      const entryMacros = extractEntryMacros(entry);
      proteinG += entryMacros.proteinG;
      carbsG += entryMacros.carbsG;
      fatG += entryMacros.fatG;
      if (entryMacros.fiberG !== undefined) {
        fiberG += entryMacros.fiberG;
        hasFiber = true;
      }
    }

    macros = {
      proteinG: roundNutrient(proteinG),
      carbsG: roundNutrient(carbsG),
      fatG: roundNutrient(fatG),
      ...(hasFiber ? { fiberG: roundNutrient(fiberG) } : {}),
    };
  }

  let waterMl: number | undefined;
  if (shareWater) {
    const waterLogs = await queryLiveWaterLogsForDate(ownerRepo, diaryDate);
    waterMl = roundNutrient(
      waterLogs.reduce((sum, log) => sum + log.amountMl, 0),
    );
  }

  let sharedEntries: SharedDiaryFoodItem[] | undefined;
  let meals: SharedDiaryMealGroup[] | undefined;

  if (shareFoods) {
    sharedEntries = diaryEntries.map((entry): SharedDiaryFoodItem => {
      // Strictly allowlist public food fields — NEVER copy `note`, medication, or weight.
      const projectedNutrients = projectEntryNutrients(
        entry.nutrients,
        shareCalories,
        shareMacros,
      );
      return {
        id: entry.id,
        meal: entry.meal,
        mealSlotId: entry.mealSlotId ?? null,
        name: entry.name,
        foodBrand: entry.foodBrand ?? null,
        grams: entry.grams,
        servings: entry.servings ?? null,
        servingId: entry.servingId ?? null,
        servingDescription: entry.servingDescription ?? null,
        source: entry.source,
        foodId: entry.foodId,
        foodProvider: entry.foodProvider ?? null,
        foodExternalId: entry.foodExternalId ?? null,
        foodQualityLabel: entry.foodQualityLabel ?? null,
        foodBarcode: entry.foodBarcode ?? null,
        ...(shareCalories
          ? { calories: roundNutrient(extractEntryCalories(entry)) }
          : {}),
        ...(shareMacros ? { macros: extractEntryMacros(entry) } : {}),
        nutrients: projectedNutrients,
      };
    });

    const mealGroups = new Map<string, SharedDiaryMealGroup>();
    for (const item of sharedEntries) {
      const groupKey = `${item.mealSlotId ?? ''}::${item.meal}`;
      let group = mealGroups.get(groupKey);
      if (!group) {
        group = {
          meal: item.meal,
          mealSlotId: item.mealSlotId,
          entries: [],
        };
        mealGroups.set(groupKey, group);
      }
      group.entries.push(item);
    }

    meals = [...mealGroups.values()].map((group) => {
      const groupCalories = shareCalories
        ? roundNutrient(
            group.entries.reduce((sum, item) => sum + (item.calories ?? 0), 0),
          )
        : undefined;

      let groupMacros: SharedMacroTotals | undefined;
      if (shareMacros) {
        let proteinG = 0;
        let carbsG = 0;
        let fatG = 0;
        let fiberG = 0;
        let hasFiber = false;
        for (const item of group.entries) {
          proteinG += item.macros?.proteinG ?? 0;
          carbsG += item.macros?.carbsG ?? 0;
          fatG += item.macros?.fatG ?? 0;
          if (item.macros?.fiberG !== undefined) {
            fiberG += item.macros.fiberG;
            hasFiber = true;
          }
        }
        groupMacros = {
          proteinG: roundNutrient(proteinG),
          carbsG: roundNutrient(carbsG),
          fatG: roundNutrient(fatG),
          ...(hasFiber ? { fiberG: roundNutrient(fiberG) } : {}),
        };
      }

      return {
        ...group,
        ...(groupCalories !== undefined ? { calories: groupCalories } : {}),
        ...(groupMacros !== undefined ? { macros: groupMacros } : {}),
      };
    });
  }

  return {
    ownerId: ownerRepo.ownerId,
    diaryDate,
    scope: resolvedPermission.scope,
    permissionId: resolvedPermission.id,
    accessLinkId,
    sharedFields: {
      calories: shareCalories,
      macros: shareMacros,
      foods: shareFoods,
      water: shareWater,
      notes: false,
      medication: false,
    },
    ...(totalCalories !== undefined ? { totalCalories } : {}),
    ...(macros !== undefined ? { macros } : {}),
    ...(waterMl !== undefined ? { waterMl } : {}),
    ...(sharedEntries !== undefined ? { entries: sharedEntries } : {}),
    ...(meals !== undefined ? { meals } : {}),
  };
}

// ---------------------------------------------------------------------------
// Copy Friend Meal Into Viewer's Own Diary (§142)
// ---------------------------------------------------------------------------

/**
 * Atomically copy shared friend meal entries into the viewer's own diary (§142).
 *
 * Guarantees:
 * - Creates independent immutable `food_diary_entries` snapshots (brand new UUIDs, `ownerId = viewerId`).
 * - Strictly sets `note: undefined` (zero note leakage even if caller passes extra fields).
 * - Supports idempotency receipt `friend-copy:<viewerId>:<requestId>` inside the same SQLite transaction.
 */
export async function copyFriendMeal(
  db: Database,
  viewerRepo: EntityRepository,
  viewerId: string,
  input: CopyFriendMealInput,
): Promise<DiaryEntry[]> {
  assertOwner(viewerRepo, viewerId);
  assertValidDiaryDate(input.targetDate);

  if (!input.sharedEntries || input.sharedEntries.length === 0) {
    throw new DomainError('EMPTY_BULK_SELECTION');
  }

  const normalizedMealName =
    input.targetMealName !== undefined
      ? mealNameSchema.parse(input.targetMealName)
      : undefined;

  const receiptKey =
    input.requestId !== undefined
      ? friendCopyReceiptKey(viewerId, input.requestId)
      : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existingRaw = await readSetting(tx, receiptKey);
      if (existingRaw) {
        const parsedReceipt = friendCopyReceiptSchema.parse(
          JSON.parse(existingRaw),
        );
        const restored: DiaryEntry[] = [];
        for (const entryId of parsedReceipt.entryIds) {
          restored.push(
            await viewerRepo.get('food_diary_entries', entryId, tx),
          );
        }
        return restored;
      }
    }

    const slot = await resolveActiveMealSlot(
      viewerRepo,
      input.targetMealSlotId,
      tx,
    );

    const created: DiaryEntry[] = [];
    const loggedAt = viewerRepo.runtime.now();

    for (const shared of input.sharedEntries) {
      const clonedNutrients = cloneNutrients(shared.nutrients);
      const mealName =
        normalizedMealName ?? slot?.label ?? mealNameSchema.parse(shared.meal);
      const foodSnapshot = buildFoodSnapshot(
        shared.name,
        clonedNutrients,
        shared.foodBrand ?? undefined,
      );

      const candidate: DiaryEntry = {
        ...viewerRepo.base(),
        diaryDate: input.targetDate,
        meal: mealName,
        name: shared.name,
        grams: shared.grams,
        source: shared.source,
        foodId: shared.foodId,
        nutrients: clonedNutrients,
        loggedAt,
        deletedAt: null,
        mealSlotId: slot ? slot.id : null,
        servingId: shared.servingId,
        servings: shared.servings,
        servingDescription: shared.servingDescription,
        note: undefined,
        foodProvider: shared.foodProvider,
        foodExternalId: shared.foodExternalId,
        foodQualityLabel: shared.foodQualityLabel,
        foodBarcode: shared.foodBarcode,
        foodBrand: shared.foodBrand,
        foodSnapshot,
      };

      const parsed = diaryEntrySchema.parse(candidate);
      const saved = await viewerRepo.save('food_diary_entries', parsed, tx);
      created.push(saved);
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'friend_copy',
          entryIds: created.map((entry) => entry.id),
        }),
      );
    }

    return created;
  });
}
