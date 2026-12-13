import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickActionSheet } from '../src/features/today/QuickActionSheet';
import { DevCommandPalette } from '../src/features/platform/DevCommandPalette';
import { GlobalSearchModal } from '../src/features/platform/GlobalSearchModal';
import { HomePersonalizationSheet } from '../src/features/platform/HomePersonalizationSheet';
import {
  ShareCardModal,
  type ShareCardExportPayload,
} from '../src/features/platform/ShareCardModal';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { platformEn, platformFr, tPlatform } from '../src/i18n/platform';
import type {
  GlobalSearchResultItem,
  SearchEngineProvider,
} from '../src/services/globalSearch';
import type { ParsedDeepLink } from '../src/services/personalization';
import {
  createDefaultHomePreferencesValues,
  type HomePreferences,
  type SearchHistoryRecord,
} from '../src/types/ecosystemPlatform';

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value },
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
  root!.root.findAll((node) => String(node.type) === type);

const findPressable = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((node) => node.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

async function tap(label: string) {
  const btn = findPressable(label);
  expect(btn, `Missing pressable "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeInto(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';

describe('Platform i18n parity & collision safety', () => {
  it('enforces 100% FR/EN parity, platform.* prefix, and zero collisions with messages.ts', () => {
    const frKeys = Object.keys(platformFr).sort();
    const enKeys = Object.keys(platformEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.every((key) => key.startsWith('platform.'))).toBe(true);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;
    for (const key of frKeys as (keyof typeof platformFr)[]) {
      expect(baseFrMap[key]).toBe(platformFr[key]);
      expect(baseEnMap[key]).toBe(platformEn[key]);
    }

    expect(tPlatform('en', 'platform.search.resultCount', { count: 4 })).toBe(
      '4 result(s)',
    );
    expect(tPlatform('fr', 'platform.search.resultCount', { count: 4 })).toBe(
      '4 résultat(s)',
    );
  });
});

describe('GlobalSearchModal UI (§241)', () => {
  it('displays recent queries, clears history, runs debounced search, and selects a result', async () => {
    const selected: GlobalSearchResultItem[] = [];
    const recorded: string[] = [];
    const onClearHistory = vi.fn();

    const provider: SearchEngineProvider = {
      id: 'mock',
      search: async ({ query }) => [
        {
          domain: 'EXERCISES',
          totalCount: 1,
          items: [
            {
              id: 'ex-1',
              domain: 'EXERCISES',
              title: `Bench Press (${query})`,
              subtitle: 'chest · barbell',
              route: 'train',
              score: 100,
            },
          ],
        },
      ],
    };

    const recentQueries: SearchHistoryRecord[] = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        owner_id: OWNER_ID,
        scope: 'EXERCISE',
        query: 'Squat',
        normalized_query: 'squat',
        searched_at: '2026-09-05T12:00:00.000Z',
      },
    ];

    await mount(
      <GlobalSearchModal
        locale="en"
        visible
        provider={provider}
        recentQueries={recentQueries}
        debounceMs={0}
        onRecordHistory={(q) => void recorded.push(q)}
        onClearHistory={onClearHistory}
        onSelectResult={(item) => void selected.push(item)}
        onClose={vi.fn()}
      />,
    );

    expect(allText()).toContain('Recent Searches');
    expect(allText()).toContain('Squat');

    const flattenStyle = (input: unknown): Record<string, unknown> => {
      if (!input) return {};
      if (typeof input === 'function') {
        return flattenStyle(input({ pressed: false }));
      }
      if (Array.isArray(input)) {
        return input.reduce<Record<string, unknown>>(
          (acc, entry) => ({ ...acc, ...flattenStyle(entry) }),
          {},
        );
      }
      return typeof input === 'object'
        ? (input as Record<string, unknown>)
        : {};
    };
    const recentChip = findPressable('Squat');
    expect(recentChip).toBeDefined();
    expect(
      flattenStyle(recentChip!.props.style).minHeight,
    ).toBeGreaterThanOrEqual(44);

    await tap('Clear History');
    expect(onClearHistory).toHaveBeenCalledTimes(1);

    await typeInto('Global search query', 'Bench');
    await act(async () => {
      await Promise.resolve();
    });

    expect(allText()).toContain('Bench Press (Bench)');
    const resultBtn = findPressable('Bench Press (Bench)');
    expect(
      flattenStyle(resultBtn!.props.style).minHeight,
    ).toBeGreaterThanOrEqual(44);
    await tap('Bench Press (Bench)');
    expect(recorded).toEqual(['Bench']);
    expect(selected).toHaveLength(1);
    expect(selected[0]?.route).toBe('train');
  });
});

describe('ShareCardModal UI (§239)', () => {
  it('excludes body weight and calories by default and includes them only after explicit opt-in', async () => {
    const sharedPayloads: ShareCardExportPayload[] = [];

    await mount(
      <ShareCardModal
        locale="en"
        visible
        input={{
          kind: 'WORKOUT',
          title: 'Push Day',
          durationMinutes: 50,
          totalSets: 16,
          bodyWeightKg: 77.2,
          caloriesKcal: 2180,
        }}
        onShare={(payload) => void sharedPayloads.push(payload)}
        onClose={vi.fn()}
      />,
    );

    // Default state: weight and calories strictly excluded from preview & export
    expect(allText()).toContain('Push Day');
    expect(allText()).not.toContain('77.2 kg');
    expect(allText()).not.toContain('2180 kcal');

    await tap('Share Card');
    expect(sharedPayloads).toHaveLength(1);
    expect(sharedPayloads[0]?.card.includedWeightKg).toBeNull();
    expect(sharedPayloads[0]?.card.includedCaloriesKcal).toBeNull();
    expect(sharedPayloads[0]?.svg).not.toContain('77.2');
    expect(sharedPayloads[0]?.svg).not.toContain('2180');

    // Explicitly opt in to both toggles
    await tap('Include body weight: Excluded');
    await tap('Include calories: Excluded');

    expect(allText()).toContain('77.2 kg');
    expect(allText()).toContain('2180 kcal');

    await tap('Share Card');
    expect(sharedPayloads).toHaveLength(2);
    expect(sharedPayloads[1]?.card.includedWeightKg).toBe(77.2);
    expect(sharedPayloads[1]?.card.includedCaloriesKcal).toBe(2180);
    expect(sharedPayloads[1]?.svg).toContain('77.2 kg');
    expect(sharedPayloads[1]?.svg).toContain('2180 kcal');
  });

  it('uses formal FR vouvoiement ("Réessayez.") on share error and proper FR colon spacing', async () => {
    const failingShare = vi.fn().mockRejectedValueOnce(new Error('SHARE_ERR'));
    await mount(
      <ShareCardModal
        locale="fr"
        visible
        input={{
          kind: 'WORKOUT',
          title: 'Séance Haut',
          bodyWeightKg: 75,
          caloriesKcal: 2000,
        }}
        onShare={failingShare}
        onClose={vi.fn()}
      />,
    );

    expect(allText()).toContain('Inclure le poids corporel : Masqué');
    expect(allText()).toContain('Inclure les calories : Masqué');

    await tap('Partager la carte');
    expect(allText()).toContain('Le partage a échoué. Réessayez.');
    expect(allText()).not.toContain('Réessaie.');
  });
});

describe('HomePersonalizationSheet UI (§235)', () => {
  it('reorders cards, hides a card, toggles compact mode, and saves the updated preferences', async () => {
    const onSave = vi.fn();
    const initialPrefs: HomePreferences = {
      id: '33333333-3333-4333-8333-333333333333',
      ownerId: OWNER_ID,
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      ...createDefaultHomePreferencesValues(),
      cardOrder: ['TRAINING', 'STREAKS', 'NUTRITION'],
      hiddenCards: ['STREAKS'],
      deletedAt: null,
    };

    await mount(
      <HomePersonalizationSheet
        locale="en"
        visible
        preferences={initialPrefs}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );

    // Clean short visible button labels without concatenated card names
    expect(allText()).not.toContain('Move Nutrition up');
    expect(allText()).not.toContain('Hide Fasting');
    expect(allText()).not.toContain('Streaks');
    expect(findPressable('Show Streaks')).toBeUndefined();

    // Move Nutrition up above Training
    await tap('Move Nutrition up');
    // Hide Fasting card
    await tap('Hide Fasting');
    // Toggle compact mode ON
    await tap('Compact mode: off');
    // Save
    await tap('Save');

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        cardOrder: expect.arrayContaining(['NUTRITION', 'TRAINING']),
        hiddenCards: ['FASTING'],
        compactMode: true,
      }),
    );
    const savedOrder = onSave.mock.calls[0]?.[0]?.cardOrder as string[];
    expect(savedOrder[0]).toBe('NUTRITION');
    expect(savedOrder[1]).toBe('TRAINING');
    expect(savedOrder).not.toContain('STREAKS');

    await tap('Reset Defaults');
    expect(allText()).not.toContain('Streaks');
    expect(findPressable('Hide Streaks')).toBeUndefined();
    expect(findPressable('Hide Progress')).toBeDefined();

    // Async save failure shows visible error alert
    onSave.mockRejectedValueOnce(new Error('SAVE_FAILED'));
    await tap('Save');
    expect(allText()).toContain(platformEn['platform.homePrefs.saveError']);
  });
});

describe('QuickActionSheet Minéral <Sheet> migration', () => {
  it('renders inside shared <Sheet> with bottom SafeAreaView and backdrop close', async () => {
    const onClose = vi.fn();
    const onSelectAction = vi.fn();
    await mount(
      <QuickActionSheet
        visible
        locale="fr"
        actions={[
          {
            id: 'START_WORKOUT',
            labelKey: 'today.quickAction.START_WORKOUT.label',
            subtitleKey: 'today.quickAction.START_WORKOUT.subtitle',
            priority: 1,
            emphasized: true,
          },
        ]}
        onSelectAction={onSelectAction}
        onClose={onClose}
      />,
    );

    expect(nodes('Modal')).toHaveLength(1);
    expect(nodes('SafeAreaView')).toHaveLength(1);
    expect(nodes('SafeAreaView')[0]!.props.edges).toEqual([
      'bottom',
      'left',
      'right',
    ]);

    // Backdrop pressable closes the sheet
    const backdrop = nodes('Pressable').find(
      (n) =>
        n.props.accessible === false && typeof n.props.onPress === 'function',
    );
    expect(backdrop).toBeDefined();
    await act(async () => {
      backdrop!.props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('DevCommandPalette UI (§242)', () => {
  it('never renders when isDev is false and runs dev actions when isDev is true', async () => {
    await mount(
      <DevCommandPalette
        locale="en"
        visible
        isDev={false}
        pendingSyncCount={3}
        onClose={vi.fn()}
      />,
    );
    expect(root!.toJSON()).toBeNull();

    const jumped: ParsedDeepLink[] = [];
    const onRunBackgroundJobs = vi.fn(async () => ({
      processed: 2,
      succeeded: 2,
      failed: 0,
      results: [],
    }));

    await mount(
      <DevCommandPalette
        locale="en"
        visible
        isDev
        pendingSyncCount={4}
        featureFlags={[
          { key: 'MEAL_SCAN', enabled: true, source: 'LOCAL_OVERRIDE' },
        ]}
        onRunBackgroundJobs={onRunBackgroundJobs}
        onJumpDeepLink={(parsed) => void jumped.push(parsed)}
        onClose={vi.fn()}
      />,
    );

    expect(allText()).toContain('DEV ONLY');
    expect(allText()).toContain('Pending sync queue ops: 4');
    expect(allText()).toContain('MEAL_SCAN: ON (LOCAL_OVERRIDE)');

    await tap('Run Pending Jobs');
    expect(onRunBackgroundJobs).toHaveBeenCalledTimes(1);
    expect(allText()).toContain('Processed 2 (2 succeeded, 0 failed).');

    // Invalid deep link shows inline error
    await typeInto('Deep link URL', 'https://evil.example.com/today');
    await tap('Jump to Link');
    expect(allText()).toContain('Invalid deep link');
    expect(jumped).toHaveLength(0);

    // Valid deep link parses and navigates
    await typeInto('Deep link URL', 'gymtrack://diary?date=2026-09-05');
    await tap('Jump to Link');
    expect(jumped).toHaveLength(1);
    expect(jumped[0]?.route).toBe('diary');
    expect(jumped[0]?.params).toEqual({ date: '2026-09-05' });
  });
});
