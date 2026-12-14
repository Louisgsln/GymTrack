import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MealScanView } from '../src/features/smartLogging/MealScanView';
import { VoiceLogView } from '../src/features/smartLogging/VoiceLogView';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  smartLoggingEn,
  smartLoggingFr,
  tSmartLogging,
} from '../src/i18n/smartLogging';
import {
  LocalFoodTextParser,
  UnconfiguredMealVisionProvider,
  UnconfiguredSpeechProvider,
  type MealVisionProvider,
  type SmartLogReviewItem,
  type SpeechProvider,
} from '../src/providers/smartLogging';
import { setup } from './helpers/database';
import type { MealScanProposalResult } from '../src/services/mealScan';
import type { VoiceLogProposalResult } from '../src/services/voiceLogging';

vi.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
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

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const SAMPLE_ITEMS: SmartLogReviewItem[] = [
  {
    itemId: 'item-1',
    rawText: '200g poulet',
    foodName: 'Blanc de poulet cuit',
    matchedFoodId: 'internal:chicken-breast-cooked',
    matchedFoodProvider: 'INTERNAL',
    quantity: 200,
    unit: 'g',
    estimatedGrams: 200,
    confidence: 0.92,
    confidenceLabel: 'HIGH',
    nutrients: {
      energy_kcal: { value: 330, unit: 'kcal' },
      protein: { value: 62, unit: 'g' },
      carbohydrates: { value: 0, unit: 'g' },
      fat: { value: 7.2, unit: 'g' },
    },
    selected: true,
    editedByUser: false,
    isEstimate: true,
  },
  {
    itemId: 'item-2',
    rawText: '150g riz',
    foodName: 'Riz blanc cuit',
    matchedFoodId: 'internal:white-rice-cooked',
    matchedFoodProvider: 'INTERNAL',
    quantity: 150,
    unit: 'g',
    estimatedGrams: 150,
    confidence: 0.75,
    confidenceLabel: 'MEDIUM',
    nutrients: {
      energy_kcal: { value: 195, unit: 'kcal' },
      protein: { value: 4.05, unit: 'g' },
      carbohydrates: { value: 42.3, unit: 'g' },
      fat: { value: 0.45, unit: 'g' },
    },
    selected: true,
    editedByUser: false,
    isEstimate: true,
  },
];

const SAMPLE_MEAL_SCAN_PROPOSAL: MealScanProposalResult = {
  proposalId: 'scan-proposal-1',
  source: 'PHOTO_SCAN',
  tempImageId: '00000000-0000-4000-8000-000000000301',
  diaryDate: '2026-09-18',
  mealSlotId: null,
  items: SAMPLE_ITEMS,
  totalNutrients: {
    energy_kcal: { value: 525, unit: 'kcal' },
    protein: { value: 66.05, unit: 'g' },
    carbohydrates: { value: 42.3, unit: 'g' },
    fat: { value: 7.65, unit: 'g' },
  },
  requiresConfirmation: true,
  isOfflineFallback: false,
  providerId: 'mock-vision',
  createdAt: '2026-09-18T12:00:00.000Z',
  isEstimate: true,
  providerStatus: 'OK',
  tempImagePurged: true,
  tempImageKeptExplicitly: false,
};

const SAMPLE_VOICE_PROPOSAL: VoiceLogProposalResult = {
  proposalId: 'voice-proposal-1',
  source: 'TEXT',
  rawTranscript: '200g poulet et 150g riz',
  diaryDate: '2026-09-18',
  mealSlotId: null,
  items: SAMPLE_ITEMS,
  totalNutrients: {
    energy_kcal: { value: 525, unit: 'kcal' },
    protein: { value: 66.05, unit: 'g' },
    carbohydrates: { value: 42.3, unit: 'g' },
    fat: { value: 7.65, unit: 'g' },
  },
  requiresConfirmation: true,
  isOfflineFallback: false,
  providerId: 'local-food-text-parser',
  createdAt: '2026-09-18T12:00:00.000Z',
  isEstimate: true,
  providerStatus: 'OK',
  parserStatus: 'OK',
};

describe('smartLogging i18n parity & messages.ts integration', () => {
  it('maintains 100% FR/EN parity, smartLogging.* prefix, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(
      smartLoggingFr,
    ).sort() as (keyof typeof smartLoggingFr)[];
    const enKeys = Object.keys(smartLoggingEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(25);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;
    for (const key of frKeys) {
      expect(key.startsWith('smartLogging.')).toBe(true);
      expect(baseFrMap[key]).toBe(smartLoggingFr[key]);
      expect(baseEnMap[key]).toBe(smartLoggingEn[key]);
    }

    expect(
      tSmartLogging('en', 'smartLogging.common.confirmedSuccess', { count: 2 }),
    ).toBe('2 item(s) logged to your food diary.');
    expect(
      tSmartLogging('fr', 'smartLogging.common.confirmedSuccess', { count: 2 }),
    ).toBe('2 aliment(s) enregistré(s) dans le journal.');
  });
});

describe('MealScanView UI (§76–§78, §179)', () => {
  it('shows honest estimate warning, CONFIG_REQUIRED notice, and keep-image opt-in toggle defaulting to OFF', async () => {
    const onPickOrScanPhoto = vi.fn(async () => SAMPLE_MEAL_SCAN_PROPOSAL);

    await mount(
      <MealScanView
        locale="en"
        diaryDate="2026-09-18"
        provider={new UnconfiguredMealVisionProvider()}
        onPickOrScanPhoto={onPickOrScanPhoto}
      />,
    );

    const rendered = allText();
    expect(rendered).toContain(
      tSmartLogging('en', 'smartLogging.common.estimateWarning'),
    );
    expect(rendered).toContain('CONFIG_REQUIRED');
    expect(rendered).toContain(
      tSmartLogging('en', 'smartLogging.mealScan.keepImageOff'),
    );

    // Toggle keep-image ON, then scan -> passes keepExplicit: true
    const keepToggle = findButton(
      tSmartLogging('en', 'smartLogging.mealScan.keepImageToggle'),
    );
    expect(keepToggle?.props.accessibilityState?.selected).toBe(false);

    await tap(tSmartLogging('en', 'smartLogging.mealScan.keepImageToggle'));
    expect(allText()).toContain(
      tSmartLogging('en', 'smartLogging.mealScan.keepImageOn'),
    );

    await tap(tSmartLogging('en', 'smartLogging.mealScan.scanButton'));
    expect(onPickOrScanPhoto).toHaveBeenCalledWith({
      keepExplicit: true,
      diaryDate: '2026-09-18',
      mealSlotId: null,
    });
  });

  it('supports editing item servings, toggling/removing items, retry, and explicit Confirm & Log', async () => {
    const configuredVision: MealVisionProvider = {
      id: 'configured-vision',
      name: 'Cloud Vision',
      isConfigured: () => true,
      analyzeMealPhoto: async () => ({
        status: 'OK',
        providerId: 'configured-vision',
        items: [],
        isEstimate: true,
      }),
    };
    const onConfirmLog = vi.fn();
    const onRetry = vi.fn();

    await mount(
      <MealScanView
        locale="en"
        diaryDate="2026-09-18"
        mealName="Lunch"
        provider={configuredVision}
        initialProposal={SAMPLE_MEAL_SCAN_PROPOSAL}
        onConfirmLog={onConfirmLog}
        onRetry={onRetry}
      />,
    );

    // Never auto-logs on mount
    expect(onConfirmLog).not.toHaveBeenCalled();
    expect(allText()).toContain('Blanc de poulet cuit');
    expect(allText()).toContain('Riz blanc cuit');
    expect(allText()).toContain('525 kcal');

    // Edit chicken quantity from 200 -> 100 (calories drop 330 -> 165, total 525 -> 360)
    await typeText(
      tSmartLogging('en', 'smartLogging.common.quantityForItem', {
        name: 'Blanc de poulet cuit',
      }),
      '100',
    );
    expect(allText()).toContain('360 kcal');

    // Exclude rice, verify total becomes 165 kcal
    await tap(
      tSmartLogging('en', 'smartLogging.common.excludeItem', {
        name: 'Riz blanc cuit',
      }),
    );
    expect(allText()).toContain('165 kcal');

    // Remove rice completely
    await tap(
      tSmartLogging('en', 'smartLogging.common.removeItem', {
        name: 'Riz blanc cuit',
      }),
    );
    expect(allText()).not.toContain('Riz blanc cuit');

    // Retry callback works
    await tap(tSmartLogging('en', 'smartLogging.common.retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);

    // Confirm & Log triggers explicit confirmed: true payload with edited items
    await tap(tSmartLogging('en', 'smartLogging.common.confirmAndLog'));
    expect(onConfirmLog).toHaveBeenCalledTimes(1);
    const payload = onConfirmLog.mock.calls[0]![0];
    expect(payload.confirmed).toBe(true);
    expect(payload.editedItems).toHaveLength(1);
    expect(payload.editedItems[0].quantity).toBe(100);
    expect(payload.editedItems[0].editedByUser).toBe(true);
    expect(payload.mealName).toBe('Lunch');
    expect(allText()).toContain(
      tSmartLogging('en', 'smartLogging.common.confirmedSuccess', { count: 1 }),
    );
  });

  it('disables Confirm & Log when all items are excluded', async () => {
    await mount(
      <MealScanView
        locale="en"
        diaryDate="2026-09-18"
        initialProposal={{
          ...SAMPLE_MEAL_SCAN_PROPOSAL,
          items: [SAMPLE_ITEMS[0]!],
        }}
        onConfirmLog={vi.fn()}
      />,
    );

    await tap(
      tSmartLogging('en', 'smartLogging.common.excludeItem', {
        name: 'Blanc de poulet cuit',
      }),
    );

    const confirmBtn = findButton(
      tSmartLogging('en', 'smartLogging.common.confirmAndLog'),
    );
    expect(confirmBtn?.props.disabled).toBe(true);
  });
});

describe('VoiceLogView UI (§79–§81)', () => {
  it('shows CONFIG_REQUIRED notice for unconfigured STT, parses manual text, edits items, and requires explicit Confirm & Log', async () => {
    const onParseTranscript = vi.fn(async () => SAMPLE_VOICE_PROPOSAL);
    const onConfirmLog = vi.fn();

    await mount(
      <VoiceLogView
        locale="en"
        diaryDate="2026-09-18"
        speechProvider={new UnconfiguredSpeechProvider()}
        onParseTranscript={onParseTranscript}
        onConfirmLog={onConfirmLog}
      />,
    );

    const initial = allText();
    expect(initial).toContain(
      tSmartLogging('en', 'smartLogging.common.estimateWarning'),
    );
    expect(initial).toContain('CONFIG_REQUIRED');

    // Type manual transcript and parse
    await typeText(
      tSmartLogging('en', 'smartLogging.voiceLog.transcriptLabel'),
      '200g poulet et 150g riz',
    );
    await tap(tSmartLogging('en', 'smartLogging.voiceLog.parseButton'));

    expect(onParseTranscript).toHaveBeenCalledWith('200g poulet et 150g riz');
    expect(onConfirmLog).not.toHaveBeenCalled();

    const afterParse = allText();
    expect(afterParse).toContain('200g poulet et 150g riz');
    expect(afterParse).toContain('Blanc de poulet cuit');
    expect(afterParse).toContain('Riz blanc cuit');

    // Edit rice quantity 150 -> 300 (195 -> 390 kcal; total 330 + 390 = 720 kcal)
    await typeText(
      tSmartLogging('en', 'smartLogging.common.quantityForItem', {
        name: 'Riz blanc cuit',
      }),
      '300',
    );
    expect(allText()).toContain('720 kcal');

    // Confirm & Log
    await tap(tSmartLogging('en', 'smartLogging.common.confirmAndLog'));
    expect(onConfirmLog).toHaveBeenCalledTimes(1);
    const payload = onConfirmLog.mock.calls[0]![0];
    expect(payload.confirmed).toBe(true);
    expect(payload.editedItems).toHaveLength(2);
    expect(payload.editedItems[1].quantity).toBe(300);
  });

  it('supports configured speech dictation button and retry', async () => {
    const configuredSpeech: SpeechProvider = {
      id: 'cloud-stt',
      name: 'Cloud STT',
      isConfigured: () => true,
      transcribeAudio: async () => ({
        status: 'OK',
        providerId: 'cloud-stt',
        transcript: '200g poulet et 150g riz',
      }),
    };
    const onRecordVoice = vi.fn(async () => ({
      ...SAMPLE_VOICE_PROPOSAL,
      source: 'VOICE' as const,
      speechStatus: 'OK' as const,
    }));
    const onRetry = vi.fn();

    await mount(
      <VoiceLogView
        locale="fr"
        diaryDate="2026-09-18"
        speechProvider={configuredSpeech}
        onRecordVoice={onRecordVoice}
        onRetry={onRetry}
      />,
    );

    expect(allText()).not.toContain('CONFIG_REQUIRED');
    await tap(tSmartLogging('fr', 'smartLogging.voiceLog.recordButton'));
    expect(onRecordVoice).toHaveBeenCalledTimes(1);
    expect(allText()).toContain('Blanc de poulet cuit');

    await tap(tSmartLogging('fr', 'smartLogging.common.retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('P1-12/P1-13: LocalFoodTextParser forwards country: fr to FoodCatalogService for FR branded text parsing', async () => {
    const s = await setup();
    try {
      const searchSpy = vi.spyOn(s.nutritionCore.catalog, 'searchFoods');
      const parser = new LocalFoodTextParser();
      const parsed = await parser.parseMealText({
        text: '1 pot skyr danone',
        locale: 'fr',
        catalogService: s.nutritionCore.catalog,
        ownerId: s.ownerId,
      });

      expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          country: 'fr',
          language: 'fr',
          includeRemote: false,
        }),
      );
      expect(parsed.items).toHaveLength(1);
      expect(parsed.items[0]?.matchedFoodProvider).toBe('OPEN_FOOD_FACTS');
    } finally {
      s.close();
    }
  });
});
