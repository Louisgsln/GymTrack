import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConflictResolver } from '../src/features/sync/ConflictResolver';
import { SyncStatusCard } from '../src/features/sync/SyncStatusCard';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { syncEn, syncFr, tSync } from '../src/i18n/sync';
import type {
  SyncDisplayStatus,
  SyncStatusSummary,
} from '../src/sync/coordinator';
import type { SyncConflictRecord } from '../src/types/authSync';

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

const BASE_SUMMARY: SyncStatusSummary = {
  pending: 0,
  syncing: 0,
  conflict: 0,
  permanentError: 0,
  synced: 12,
  openConflicts: 0,
  lastSyncedAt: '2026-09-05T12:30:00.000Z',
};

const SAMPLE_CONFLICT: SyncConflictRecord = {
  operationId: '11111111-1111-4111-8111-111111111111',
  ownerId: '22222222-2222-4222-8222-222222222222',
  entityType: 'workouts',
  entityId: '33333333-3333-4333-8333-333333333333',
  localRevision: 2,
  remoteRevision: 2,
  localPayload: {
    id: '33333333-3333-4333-8333-333333333333',
    ownerId: '22222222-2222-4222-8222-222222222222',
    revision: 2,
    createdAt: '2026-09-05T12:00:00.000Z',
    updatedAt: '2026-09-05T12:06:00.000Z',
    title: 'Local Push Session',
    notes: 'Local note kept',
    startedAt: '2026-09-05T12:00:00.000Z',
    finishedAt: null,
    status: 'ACTIVE',
    privacy: 'PRIVATE',
    routineId: null,
    restEndsAt: null,
  },
  remotePayload: {
    id: '33333333-3333-4333-8333-333333333333',
    ownerId: '22222222-2222-4222-8222-222222222222',
    revision: 2,
    createdAt: '2026-09-05T12:00:00.000Z',
    updatedAt: '2026-09-05T12:05:00.000Z',
    title: 'Remote Upper Push',
    notes: 'Remote note',
    startedAt: '2026-09-05T12:00:00.000Z',
    finishedAt: null,
    status: 'ACTIVE',
    privacy: 'PRIVATE',
    routineId: null,
    restEndsAt: null,
  },
  detectedAt: '2026-09-05T12:07:00.000Z',
  resolvedAt: null,
  resolution: null,
};

describe('Sync i18n parity & integration', () => {
  it('maintains 100% FR/EN parity, sync.* prefix, and exact integration in messages.ts', () => {
    const frKeys = Object.keys(syncFr).sort() as (keyof typeof syncFr)[];
    const enKeys = Object.keys(syncEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(20);

    for (const key of frKeys) {
      expect(key.startsWith('sync.')).toBe(true);
      expect(syncFr[key].trim().length).toBeGreaterThan(0);
      expect(syncEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFr[key]).toBe(syncFr[key]);
      expect(baseEn[key]).toBe(syncEn[key]);
    }

    expect(tSync('en', 'sync.counts.pending', { count: 4 })).toBe('Pending: 4');
    expect(tSync('fr', 'sync.counts.pending', { count: 4 })).toBe(
      'En attente : 4',
    );
  });
});

describe('SyncStatusCard UI', () => {
  it.each<SyncDisplayStatus>([
    'LOCAL_ONLY',
    'UNCONFIGURED',
    'OFFLINE',
    'SYNCED',
    'PENDING',
    'CONFLICT',
  ])(
    'renders honest %s status and enforces Sync Now disabled state',
    async (status) => {
      const onSyncNow = vi.fn();
      await mount(
        <SyncStatusCard
          locale="en"
          status={status}
          summary={{
            ...BASE_SUMMARY,
            pending: status === 'PENDING' ? 3 : 0,
            conflict: status === 'CONFLICT' ? 1 : 0,
            openConflicts: status === 'CONFLICT' ? 1 : 0,
          }}
          onSyncNow={onSyncNow}
        />,
      );

      const text = allText();
      expect(text).toContain(tSync('en', `sync.status.${status}`));

      const syncBtn = findButton('Sync Now');
      expect(syncBtn).toBeDefined();
      const shouldBeDisabled =
        status === 'LOCAL_ONLY' ||
        status === 'UNCONFIGURED' ||
        status === 'OFFLINE';
      expect(syncBtn!.props.disabled).toBe(shouldBeDisabled);
    },
  );

  it('triggers Sync Now when enabled, disables while syncing, and shows Resolve Conflicts CTA', async () => {
    const onSyncNow = vi.fn();
    const onResolveConflicts = vi.fn();
    await mount(
      <SyncStatusCard
        locale="en"
        status="CONFLICT"
        summary={{
          pending: 2,
          syncing: 0,
          conflict: 1,
          permanentError: 1,
          synced: 5,
          openConflicts: 2,
          lastSyncedAt: null,
        }}
        onSyncNow={onSyncNow}
        onResolveConflicts={onResolveConflicts}
      />,
    );

    const text = allText();
    expect(text).toContain('Pending: 2');
    expect(text).toContain('Conflicts: 2');
    expect(text).toContain('Permanent errors: 1');
    expect(text).toContain('Never synced');

    await tap('Sync Now');
    expect(onSyncNow).toHaveBeenCalledTimes(1);

    await tap('Resolve Conflicts (2)');
    expect(onResolveConflicts).toHaveBeenCalledTimes(1);

    // Re-render while syncing -> button disabled and shows syncing label
    await mount(
      <SyncStatusCard
        locale="en"
        status="PENDING"
        summary={{ ...BASE_SUMMARY, pending: 1 }}
        syncing
        onSyncNow={onSyncNow}
      />,
    );
    const syncingBtn = findButton('Syncing…');
    expect(syncingBtn).toBeDefined();
    expect(syncingBtn!.props.disabled).toBe(true);
  });
});

describe('ConflictResolver UI', () => {
  it('shows empty state when no open conflicts exist', async () => {
    await mount(
      <ConflictResolver locale="en" conflicts={[]} onResolve={vi.fn()} />,
    );
    expect(allText()).toContain('No open sync conflicts.');
  });

  it('displays entity type, revisions, field diffs, and triggers KEEP_LOCAL and KEEP_REMOTE', async () => {
    const onResolve = vi.fn();
    await mount(
      <ConflictResolver
        locale="en"
        conflicts={[SAMPLE_CONFLICT]}
        onResolve={onResolve}
      />,
    );

    const text = allText();
    expect(text).toContain('Workout · Local Push Session');
    expect(text).not.toContain('workouts · 33333333');
    expect(text).not.toContain('33333333');
    expect(text).toContain('Local v2 · Remote v2');
    expect(text).toContain('Changed fields (2)');
    expect(text).toContain('Title');
    expect(text).toContain('Notes');
    expect(text).toContain('Local: Local Push Session');
    expect(text).toContain('Remote: Remote Upper Push');

    await tap('Keep Local');
    expect(onResolve).toHaveBeenCalledWith({
      operationId: SAMPLE_CONFLICT.operationId,
      resolution: 'KEEP_LOCAL',
    });

    await tap('Keep Remote');
    expect(onResolve).toHaveBeenCalledWith({
      operationId: SAMPLE_CONFLICT.operationId,
      resolution: 'KEEP_REMOTE',
    });
  });

  it('supports interactive per-field Merge choosing Remote title + Local notes', async () => {
    const onResolve = vi.fn();
    await mount(
      <ConflictResolver
        locale="en"
        conflicts={[SAMPLE_CONFLICT]}
        onResolve={onResolve}
      />,
    );

    await tap('Merge');
    await tap('Use remote (Title)');
    await tap('Apply Merge');

    expect(onResolve).toHaveBeenCalledTimes(1);
    const call = onResolve.mock.calls[0]![0];
    expect(call.operationId).toBe(SAMPLE_CONFLICT.operationId);
    expect(call.resolution).toBe('MERGED');
    expect(call.mergedPayload).toMatchObject({
      id: SAMPLE_CONFLICT.entityId,
      ownerId: SAMPLE_CONFLICT.ownerId,
      revision: 3,
      title: 'Remote Upper Push',
      notes: 'Local note kept',
    });
  });

  it('disables Keep Remote and Merge when remotePayload is unavailable', async () => {
    const onResolve = vi.fn();
    await mount(
      <ConflictResolver
        locale="en"
        conflicts={[{ ...SAMPLE_CONFLICT, remotePayload: null }]}
        onResolve={onResolve}
      />,
    );

    expect(allText()).toContain('Remote version is currently unavailable');
    expect(findButton('Keep Local')!.props.disabled).toBe(false);
    expect(findButton('Keep Remote')!.props.disabled).toBe(true);
    expect(findButton('Merge')!.props.disabled).toBe(true);
  });

  it('P2-21: translates SQL tables to human labels in FR, hides raw UUIDs, and formats structured objects cleanly without raw JSON', async () => {
    const diaryConflict: SyncConflictRecord = {
      operationId: '44444444-4444-4444-8444-444444444444',
      ownerId: '22222222-2222-4222-8222-222222222222',
      entityType: 'food_diary_entries',
      entityId: '55555555-5555-4555-8555-555555555555',
      localRevision: 3,
      remoteRevision: 4,
      localPayload: {
        id: '55555555-5555-4555-8555-555555555555',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 3,
        foodSnapshot: { name: 'Poulet rôti', brand: 'Ferme' },
        nutrients: { energy_kcal: { value: 320, unit: 'kcal' } },
        quantity: 150,
      },
      remotePayload: {
        id: '55555555-5555-4555-8555-555555555555',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 4,
        foodSnapshot: { name: 'Poulet rôti', brand: 'Bio' },
        nutrients: { energy_kcal: { value: 360, unit: 'kcal' } },
        quantity: 180,
      },
      detectedAt: '2026-09-05T12:10:00.000Z',
      resolvedAt: null,
      resolution: null,
    };

    await mount(
      <ConflictResolver
        locale="fr"
        conflicts={[diaryConflict]}
        onResolve={vi.fn()}
      />,
    );

    const text = allText();
    expect(text).toContain('Entrée alimentaire · Poulet rôti');
    expect(text).not.toContain('food_diary_entries');
    expect(text).not.toContain('55555555');
    expect(text).not.toContain('{"name"');
    expect(text).toContain('Quantité');
    expect(text).toContain('Valeurs nutritionnelles');
    expect(text).toContain('320 kcal');
    expect(text).toContain('360 kcal');
  });
});
