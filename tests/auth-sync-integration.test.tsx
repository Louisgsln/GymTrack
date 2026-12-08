import { renderedText } from './helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoundAccountView } from '../src/features/auth/ConnectedAccountView';
import { authEn } from '../src/i18n/auth';
import { syncEn } from '../src/i18n/sync';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { upsertSyncConflict } from '../src/sync/conflicts';
import { setup } from './helpers/database';

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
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

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'en', weightUnit: 'kg' });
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

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

async function flush(rounds = 8) {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 2));
    });
  }
}

async function waitUntil(predicate: () => boolean, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
  await flush();
}

async function typeInto(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

describe('ConnectedAccountView offline SQLite v12 integration (§10, §11, §163–§165)', () => {
  it('renders honest unconfigured auth, persists onboarding + conflict resolution on disk, and survives reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-auth-sync-ui-'));
    const dbPath = join(dir, 'account.db');
    let activeDb: Awaited<ReturnType<typeof setup>> | null = null;

    try {
      activeDb = await setup(dbPath);
      const ownerId = activeDb.ownerId;

      // Seed a real workout so sync_queue has pending operations and an open conflict to resolve
      const workout = await activeDb.training.start('Local Push Session');
      const queuedOp = await activeDb.db.first<{ operation_id: string }>(
        'SELECT operation_id FROM sync_queue WHERE owner_id = ? AND entity_id = ? ORDER BY rowid ASC LIMIT 1',
        [ownerId, workout.id],
      );
      expect(queuedOp).toBeTruthy();

      await upsertSyncConflict(activeDb.db, {
        operationId: queuedOp!.operation_id,
        ownerId,
        entityType: 'workouts',
        entityId: workout.id,
        localRevision: 1,
        remoteRevision: 1,
        localPayload: { ...workout, title: 'Local Push Session' },
        remotePayload: { ...workout, title: 'Remote Upper Push' },
        detectedAt: activeDb.clock.value,
        resolvedAt: null,
        resolution: null,
      });

      const qc1 = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={qc1}>
            <BoundAccountView
              authSync={activeDb!.authSync}
              locale="en"
              nowDate="2026-09-05"
              asModal={false}
            />
          </QueryClientProvider>,
        );
      });
      await waitUntil(() => !allText().includes('Opening your data'));

      // 1. Account tab shows honest UNCONFIGURED / CONFIG_REQUIRED state (no fake auth)
      const accountText = allText();
      expect(accountText).toContain(authEn['auth.status.UNCONFIGURED']);
      expect(accountText).toContain(authEn['auth.unconfiguredTitle']);
      expect(accountText).toContain('Active database: gymtrack.db');

      // 2. Onboarding tab: complete progressive steps & verify SQLite persistence
      await tap('Profile');
      expect(allText()).toContain('Profile setup in progress');
      expect(allText()).toContain('1/6');

      await typeInto('Display name', 'Camille Lift');
      await typeInto('Username', 'camille_lift');
      await tap('Next');

      // Step 2/6 Body Metrics -> skip optional step
      expect(allText()).toContain('2/6');
      await tap('Skip Step');

      // Step 3/6 Goals -> skip
      expect(allText()).toContain('3/6');
      await tap('Skip Step');

      // Step 4/6 Training -> skip
      expect(allText()).toContain('4/6');
      await tap('Skip Step');

      // Step 5/6 Dietary -> skip
      expect(allText()).toContain('5/6');
      await tap('Skip Step');

      // Step 6/6 Review -> Finish
      expect(allText()).toContain('6/6');
      expect(allText()).toContain('Camille Lift');
      await tap('Finish');

      expect(allText()).toContain('Profile completed');
      const savedProfile = await activeDb.authSync.getUserProfile();
      expect(savedProfile?.displayName).toBe('Camille Lift');
      expect(savedProfile?.username).toBe('camille_lift');
      expect(savedProfile?.onboardingCompleted).toBe(true);
      expect(savedProfile?.onboardingStep).toBe(6);

      // 3. Sync tab: displays real pending count & open conflict, and resolves conflict explicitly
      await tap('Sync');
      const syncTextBefore = allText();
      expect(syncTextBefore).toContain(syncEn['sync.status.UNCONFIGURED']);
      expect(syncTextBefore).toContain('Conflicts: 1');
      expect(syncTextBefore).toContain('Local Push Session');
      expect(syncTextBefore).toContain('Remote Upper Push');

      await tap('Resolve Conflicts (1)');
      await tap('Keep Remote');
      expect(allText()).toContain('Conflicts: 0');
      expect(allText()).toContain(syncEn['sync.conflicts.empty']);
      expect(await activeDb.authSync.listOpenSyncConflicts()).toHaveLength(0);
      expect((await activeDb.repo.get('workouts', workout.id)).title).toBe(
        'Remote Upper Push',
      );

      // 4. Close on-disk SQLite DB, reopen from disk, remount & verify durable persistence
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      activeDb.close();
      activeDb = null;

      activeDb = await setup(dbPath, ownerId);
      const qc2 = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={qc2}>
            <BoundAccountView
              authSync={activeDb!.authSync}
              initialSection="onboarding"
              locale="en"
              nowDate="2026-09-05"
              asModal={false}
            />
          </QueryClientProvider>,
        );
      });
      await waitUntil(() => !allText().includes('Opening your data'));

      expect(allText()).toContain('Profile completed');
      const reopenedProfile = await activeDb.authSync.getUserProfile();
      expect(reopenedProfile?.displayName).toBe('Camille Lift');
      expect(reopenedProfile?.onboardingCompleted).toBe(true);

      await tap('Sync');
      expect(allText()).toContain('Conflicts: 0');
      expect((await activeDb.repo.get('workouts', workout.id)).title).toBe(
        'Remote Upper Push',
      );
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = undefined;
      }
      activeDb?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
