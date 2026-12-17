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
  type SmartLogReviewItem,
  type SpeechProvider,
} from '../src/providers/smartLogging';
import { setup } from './helpers/database';
import type { MealScanProposalResult } from '../src/services/mealScan';
import type { VoiceLogProposalResult } from '../src/services/voiceLogging';

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  ActivityIndicator: 'ActivityIndicator',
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

describe('AI Scan photo review', () => {
  const en = smartLoggingEn;
  const photo = {
    uri: 'file:///cache/meal.jpg',
    mimeType: 'image/jpeg',
    byteSize: 4000,
  };
  const lunch = { id: 'slot-1', label: 'Lunch', key: 'LUNCH' };
  const props = {
    locale: 'en' as const,
    diaryDate: SAMPLE_MEAL_SCAN_PROPOSAL.diaryDate,
    mealSlots: [lunch],
    mealSlotId: lunch.id,
    provider: { isConfigured: () => true },
    onPickPhoto: async () => photo,
    onAnalyzePhoto: async () => SAMPLE_MEAL_SCAN_PROPOSAL,
    onCancel: vi.fn(),
    onConfirmLog: vi.fn(),
  };
  const quantity = 'Quantity for Blanc de poulet cuit';
  const analyze = async () => {
    await tap(en['smartLogging.mealScan.gallery']);
    await tap(en['smartLogging.mealScan.scanButton']);
  };

  it('disables analysis and offers a way back when the provider is unavailable', async () => {
    const onCancel = vi.fn();
    await mount(
      <MealScanView
        {...props}
        provider={new UnconfiguredMealVisionProvider()}
        onCancel={onCancel}
      />,
    );
    expect(allText()).toContain(en['smartLogging.mealScan.accountRequired']);
    expect(allText()).toContain('AI Scan');
    expect(allText()).not.toContain('CONFIG_REQUIRED');
    await tap(en['smartLogging.mealScan.camera']);
    expect(
      findButton(en['smartLogging.mealScan.scanButton'])?.props.disabled,
    ).toBe(true);
    await tap(en['smartLogging.mealScan.back']);
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('handles denied camera permission and ignores repeated taps on Analyze and Add', async () => {
    const onPickPhoto = vi
      .fn(props.onPickPhoto)
      .mockRejectedValueOnce(new Error('CAMERA_PERMISSION_DENIED'));
    const onAnalyzePhoto = vi.fn(props.onAnalyzePhoto);
    const onConfirmLog = vi.fn();
    await mount(
      <MealScanView
        {...props}
        {...{ onPickPhoto, onAnalyzePhoto, onConfirmLog }}
      />,
    );
    await tap(en['smartLogging.mealScan.camera']);
    expect(allText()).toContain('camera');
    expect(onAnalyzePhoto).not.toHaveBeenCalled();
    await tap(en['smartLogging.mealScan.gallery']);
    const doubleTap = async (label: string) => {
      const button = findButton(label)!;
      await act(async () => {
        await Promise.all([button.props.onPress(), button.props.onPress()]);
      });
    };
    await doubleTap(en['smartLogging.mealScan.scanButton']);
    expect(onAnalyzePhoto).toHaveBeenCalledOnce();
    await doubleTap(en['smartLogging.mealScan.add']);
    expect(onConfirmLog).toHaveBeenCalledOnce();
  });

  it('only analyzes a preview on request, purges it and requires explicit confirmation', async () => {
    const dispose = vi.fn(async () => {});
    const onPickPhoto = vi.fn(async () => ({ ...photo, dispose }));
    const onAnalyzePhoto = vi.fn(props.onAnalyzePhoto);
    const onConfirmLog = vi.fn();
    await mount(
      <MealScanView
        {...props}
        {...{ onPickPhoto, onAnalyzePhoto, onConfirmLog }}
      />,
    );
    await tap(en['smartLogging.mealScan.camera']);
    expect(onPickPhoto).toHaveBeenCalledWith('CAMERA');
    expect(onAnalyzePhoto).not.toHaveBeenCalled();
    await tap(en['smartLogging.mealScan.change']);
    expect(dispose).toHaveBeenCalledOnce();
    await analyze();
    expect(onAnalyzePhoto).toHaveBeenCalledExactlyOnceWith({
      image: {
        localUri: photo.uri,
        mimeType: photo.mimeType,
        byteSize: photo.byteSize,
      },
      diaryDate: props.diaryDate,
      mealSlotId: lunch.id,
      locale: 'en',
      keepExplicit: false,
    });
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(onConfirmLog).not.toHaveBeenCalled();
    expect(allText()).toContain('525 kcal');
    await typeText(quantity, '100,0');
    expect(allText()).toContain('360 kcal');
    await tap('Exclude Riz blanc cuit');
    expect(allText()).toContain('165 kcal');
    await tap(en['smartLogging.mealScan.add']);
    expect(onConfirmLog).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        confirmed: true,
        diaryDate: props.diaryDate,
        mealSlotId: lunch.id,
        mealName: lunch.label,
        editedItems: [
          expect.objectContaining({ quantity: 100, editedByUser: true }),
        ],
      }),
    );
  });

  it('ignores invalid quantities on excluded items and blocks empty selections', async () => {
    await mount(<MealScanView {...props} />);
    await analyze();
    const disabled = () =>
      findButton(en['smartLogging.mealScan.add'])?.props.disabled;
    for (const value of ['0', '', '100001']) {
      await typeText(quantity, value);
      expect(disabled()).toBe(true);
    }
    await tap('Exclude Blanc de poulet cuit');
    expect(disabled()).toBe(false);
    await tap('Exclude Riz blanc cuit');
    expect(disabled()).toBe(true);
    await tap('Include Blanc de poulet cuit');
    expect(disabled()).toBe(true);
    await typeText(quantity, '150');
    expect(disabled()).toBe(false);
    await tap(en['smartLogging.mealScan.change']);
    expect(findButton(en['smartLogging.mealScan.add'])).toBeUndefined();
    expect(findButton(en['smartLogging.mealScan.camera'])).toBeDefined();
  });

  it('uses the same confirmation key if saving needs a retry', async () => {
    const onConfirmLog = vi
      .fn()
      .mockRejectedValueOnce(new Error('save'))
      .mockResolvedValueOnce(undefined);
    await mount(<MealScanView {...props} onConfirmLog={onConfirmLog} />);
    await analyze();
    await tap(en['smartLogging.mealScan.add']);
    expect(allText()).toContain(en['smartLogging.common.errorGeneric']);
    await tap(en['smartLogging.mealScan.add']);
    expect(onConfirmLog.mock.calls[0]![0].requestId).toBeTruthy();
    expect(onConfirmLog.mock.calls[1]![0].requestId).toBe(
      onConfirmLog.mock.calls[0]![0].requestId,
    );
  });

  it.each([
    ['OFFLINE', en['smartLogging.mealScan.offline']],
    ['UNAVAILABLE', en['smartLogging.mealScan.failed']],
    ['CONFIG_REQUIRED', en['smartLogging.mealScan.configRequiredNotice']],
    ['OK', en['smartLogging.mealScan.empty']],
  ] as const)(
    'shows a useful notice and allows another photo for %s without results',
    async (providerStatus, message) => {
      await mount(
        <MealScanView
          {...props}
          onAnalyzePhoto={async () => ({
            ...SAMPLE_MEAL_SCAN_PROPOSAL,
            items: [],
            providerStatus,
          })}
        />,
      );
      await analyze();
      expect(allText()).toContain(message);
      expect(findButton(en['smartLogging.mealScan.camera'])).toBeDefined();
      expect(findButton(en['smartLogging.mealScan.add'])).toBeUndefined();
    },
  );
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
