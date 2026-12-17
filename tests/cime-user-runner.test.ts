import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
import { PhotoComparisonView } from '../src/features/progress/PhotoComparisonView';
import { ProgressOverview } from '../src/features/progress/ProgressOverview';
import { ProgressPhotosView } from '../src/features/progress/ProgressPhotosView';
import { expoProgressPhotoPicker } from '../src/features/progress/photoNative';
import { MedicationTrackingView } from '../src/features/health/MedicationTrackingView';
import { SideEffectView } from '../src/features/health/SideEffectView';
import { TodayDashboard } from '../src/features/today/TodayDashboard';
import { buildTodayDashboardSummary } from '../src/features/today/model';
import { OnboardingFlow } from '../src/features/onboarding/OnboardingFlow';
import { RunLogSheet } from '../src/features/running/RunLogSheet';
import { garminWorkoutCode } from '../src/features/running/garminCode';
import { garminPlanChoices } from '../src/features/running/garminMatch';
import { garminWorkoutCode as legacyGarminWorkoutCode } from '../src/features/running/garminWorkout';
import { tProgress } from '../src/i18n/progress';
import { tProgressPhotos } from '../src/i18n/progressPhotos';
import { tMedication } from '../src/i18n/medication';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { saveOnboardingStep } from '../src/services/onboarding';
import type { ProgressPhotoItem } from '../src/services/progressPhotos';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

const nativeMocks = vi.hoisted(() => ({
  launchImageLibraryAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
  requestCameraPermissionsAsync: vi.fn(),
  getPendingResultAsync: vi.fn(),
  appStateListeners: new Set<(state: string) => void>(),
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEW');
  },
}));

vi.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: {
    Automatic: 'automatic',
    Current: 'current',
    Compatible: 'compatible',
  },
  requestCameraPermissionsAsync: nativeMocks.requestCameraPermissionsAsync,
  launchCameraAsync: nativeMocks.launchCameraAsync,
  launchImageLibraryAsync: nativeMocks.launchImageLibraryAsync,
  getPendingResultAsync: nativeMocks.getPendingResultAsync,
}));

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async (_alg: string, bytes: Uint8Array) =>
    Uint8Array.from([0xab, 0xcd, bytes.length & 0xff, 0x01]).buffer,
}));

vi.mock('expo-file-system', () => ({
  File: class {
    exists = false;
    size = 0;
  },
  Directory: class {
    create() {
      return undefined;
    }
  },
  FileMode: { ReadOnly: 'r' },
  Paths: { document: 'file:///document' },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      nativeMocks.appStateListeners.add(listener);
      return {
        remove: () => {
          nativeMocks.appStateListeners.delete(listener);
        },
      };
    },
  },
  Alert: { alert: vi.fn() },
  Image: 'Image',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Modal: 'Modal',
  PanResponder: {
    create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
  },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({
    width: 390,
    height: 844,
    scale: 3,
    fontScale: 1,
  }),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  nativeMocks.launchImageLibraryAsync.mockReset();
  nativeMocks.launchCameraAsync.mockReset();
  nativeMocks.requestCameraPermissionsAsync.mockReset();
  nativeMocks.getPendingResultAsync.mockReset();
  nativeMocks.appStateListeners.clear();
  usePreferences.setState({ locale: 'en', weightUnit: 'kg' });
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

async function waitFor(predicate: () => boolean, label: string, tries = 40) {
  for (let i = 0; i < tries; i++) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
  }
  expect(predicate(), label).toBe(true);
}

const nodes = (type: string) =>
  root!.root.findAll((node) => String(node.type) === type);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

const findButton = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((node) => node.props.accessibilityLabel === label);

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function tapTestId(testID: string) {
  const node = root!.root.findByProps({ testID });
  await act(async () => {
    await node.props.onPress();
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

const PHOTO_A: ProgressPhotoItem = {
  photo: {
    id: '22222222-2222-4222-8222-222222222221',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-07-01T08:00:00.000Z',
    updatedAt: '2026-07-01T08:00:00.000Z',
    diaryDate: '2026-07-01',
    pose: 'FRONT',
    visibility: 'PRIVATE',
    weightKgSnapshot: 70,
    mimeType: 'image/jpeg',
    byteSize: 100_000,
    width: 1080,
    height: 1440,
    capturedAt: '2026-07-01T08:00:00.000Z',
    deletedAt: null,
  },
  localUri: 'file:///private/photos/a.jpg',
};

const PHOTO_B: ProgressPhotoItem = {
  photo: {
    ...PHOTO_A.photo,
    id: '22222222-2222-4222-8222-222222222222',
    diaryDate: '2026-08-01',
    weightKgSnapshot: 68.5,
  },
  localUri: 'file:///private/photos/b.jpg',
};

describe('Clara (Runner + Health/Progress) bug fixes & perf optimizations', () => {
  it('UR-1: requests Compatible asset representation in launchImageLibraryAsync so iOS HEIC photos transcode to JPEG', async () => {
    nativeMocks.launchImageLibraryAsync.mockResolvedValue({
      canceled: true,
      assets: null,
    });

    const result = await expoProgressPhotoPicker.pick();
    expect(result).toBeNull();
    expect(nativeMocks.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ['images'],
        preferredAssetRepresentationMode: 'compatible',
      }),
    );
  });

  it('UR-3: wires measurementSystem="imperial" from profile.measurementUnit="in" to BodyMetricsView', async () => {
    const ctx = await setup();
    await saveOnboardingStep(ctx.db, ctx.repo, ctx.repo.ownerId, {
      step: 0,
      patch: { measurementUnit: 'in' },
    });
    await ctx.healthProgress.ensureDefaultMeasurementTypes();
    const types = await ctx.healthProgress.listMeasurementTypes();
    const waist = types.find((t) => t.key === 'waist')!;
    await ctx.healthProgress.logMeasurement({
      measurementTypeId: waist.id,
      diaryDate: '2026-09-10',
      valueCanonical: 81.28, // 32.0 in
    });

    const queryClient = createLocalQueryClient();
    await mount(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(BoundProgressView, {
          initialTab: 'BODY',
          referenceDate: '2026-09-15',
          healthProgress: ctx.healthProgress,
          planningPhotos: ctx.planningPhotos,
        }),
      ),
    );

    await waitFor(
      () =>
        root!.root.findAllByProps({ testID: 'body-tab-measurements' }).length >
        0,
      'BodyMetricsView loaded',
    );
    await tapTestId('body-tab-measurements');

    const text = allText();
    expect(text).toContain('32 in');
    expect(text).not.toContain('81.3 cm');
  });

  it('UR-4: renders Weekly Digest workout volume and WEIGHT_CHANGE highlight in lb when weightUnit="lb" (EN & FR)', async () => {
    expect(
      tProgress('en', 'progress.digest.workouts', {
        count: 3,
        volume: '2205',
        unit: 'lb',
      }),
    ).toBe('Workouts: 3 (2205 lb)');
    expect(
      tProgress('fr', 'progress.digest.workouts', {
        count: 3,
        volume: '2205',
        unit: 'lb',
      }),
    ).toBe('Séances : 3 (2205 lb)');
    expect(
      tProgress('en', 'progress.digest.highlight.WEIGHT_CHANGE', {
        value: '-2.2',
        unit: 'lb',
      }),
    ).toBe('7-day weight change: -2.2 lb');
    expect(
      tProgress('fr', 'progress.digest.highlight.WEIGHT_CHANGE', {
        value: '-2.2',
        unit: 'lb',
      }),
    ).toBe('Évolution du poids sur 7 jours : -2.2 lb');

    await mount(
      React.createElement(ProgressOverview, {
        locale: 'en',
        weightUnit: 'lb',
        overview: {
          asOfDate: '2026-09-15',
          periodDays: 30,
          periodStartDate: '2026-08-17',
          weightTrend: {
            period: '30D',
            referenceDate: '2026-09-15',
            points: [],
            startKg: 71,
            latestKg: 70,
            latestMovingAverage7dKg: 70,
            deltaKg: -1,
            minKg: 70,
            maxKg: 71,
          },
          measurements: [],
          latestWeightKg: 70,
          workoutsLast7d: 3,
          workoutsLast30d: 10,
          completedDaysLast7d: 5,
          periodWorkoutsCompleted: 3,
          periodTrainingVolumeKg: 1000,
          waterGoalMl: 2500,
          loggedNutritionDaysPeriod: 7,
          streaks: {
            asOfDate: '2026-09-15',
            logging: {
              currentDays: 7,
              longestDays: 7,
              lastActiveDate: '2026-09-15',
            },
            training: {
              currentDays: 3,
              longestDays: 3,
              lastActiveDate: '2026-09-15',
            },
            water: {
              currentDays: 5,
              longestDays: 5,
              lastActiveDate: '2026-09-15',
            },
            completion: {
              currentDays: 5,
              longestDays: 5,
              lastActiveDate: '2026-09-15',
            },
          },
        },
        weeklyDigest: {
          startDate: '2026-09-09',
          endDate: '2026-09-15',
          daysLogged: 7,
          daysCompleted: 5,
          averageCalories: 2100,
          averageProteinG: 140,
          averageCarbsG: 220,
          averageFatG: 65,
          workoutsCompleted: 3,
          totalVolumeKg: 1000,
          totalWaterMl: 15400,
          averageWaterMl: 2200,
          totalSteps: 56000,
          totalActivityCalories: 2400,
          weightStartKg: 71,
          weightEndKg: 70,
          weightChangeKg: -1,
          highlights: [{ kind: 'WEIGHT_CHANGE', value: -1 }],
        },
        foodGroupInsights: [],
        reminderPrefs: { enabled: false },
      }),
    );

    // Open More -> Weekly digest sheet
    await tapTestId('progress-more');
    await tap(tProgress('en', 'progress.digest.title'));

    const text = allText();
    expect(text).toContain('Workouts: 3 (2205 lb)');
    expect(text).toContain('7-day weight change: -2.2 lb');
    expect(text).not.toContain('1000 kg');
  });

  it('UR-5: persists discreetMode & lockEnabled in local_settings, re-locks on mount/background, and blurs PhotoComparisonView', async () => {
    const ctx = await setup();
    const queryClient = createLocalQueryClient();
    await mount(
      React.createElement(
        QueryClientProvider,
        { client: queryClient },
        React.createElement(BoundProgressView, {
          initialTab: 'PHOTOS',
          referenceDate: '2026-09-15',
          healthProgress: ctx.healthProgress,
          planningPhotos: ctx.planningPhotos,
        }),
      ),
    );

    await waitFor(
      () =>
        root!.root.findAllByProps({ testID: 'progress-photos-discreet-toggle' })
          .length > 0,
      'ProgressPhotosView loaded',
    );

    await tapTestId('progress-photos-discreet-toggle');
    await tapTestId('progress-photos-lock-toggle');

    // Wait for persistence in local_settings
    await waitFor(() => true, 'flush');
    const saved = await ctx.db.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key = ?',
      [`progress-photos-privacy:${ctx.planningPhotos.ownerId}`],
    );
    expect(JSON.parse(saved!.value)).toEqual({
      discreetMode: true,
      lockEnabled: true,
    });

    // Unmount and remount with a fresh QueryClient to simulate leaving & returning to Photos
    await act(async () => {
      root!.unmount();
    });
    root = undefined;

    const freshClient = createLocalQueryClient();
    await mount(
      React.createElement(
        QueryClientProvider,
        { client: freshClient },
        React.createElement(BoundProgressView, {
          initialTab: 'PHOTOS',
          referenceDate: '2026-09-15',
          healthProgress: ctx.healthProgress,
          planningPhotos: ctx.planningPhotos,
        }),
      ),
    );

    await waitFor(
      () =>
        root!.root.findAllByProps({ testID: 'progress-photos-locked-curtain' })
          .length > 0,
      'Remounted ProgressPhotosView is locked',
    );
    const discreetBtn = root!.root.findByProps({
      testID: 'progress-photos-discreet-toggle',
    });
    expect(discreetBtn.props.accessibilityState.selected).toBe(true);

    // Also verify background re-lock and PhotoComparisonView discreet blur (side-by-side + slider)
    await act(async () => {
      root!.unmount();
    });
    root = undefined;

    await mount(
      React.createElement(ProgressPhotosView, {
        locale: 'en',
        defaultDate: '2026-09-15',
        initialDiscreetMode: true,
        initialPrivacyLocked: true,
        initialLockEnabled: true,
        items: [PHOTO_A, PHOTO_B],
        onAuthenticateUnlock: () => true,
        onAddPhoto: () => true,
        onDeletePhoto: () => undefined,
      }),
    );

    expect(
      root!.root.findAllByProps({ testID: 'progress-photos-locked-curtain' }),
    ).toHaveLength(1);

    // Unlock photos, select both, and open Compare
    await tapTestId('progress-photos-unlock-cta');
    expect(
      root!.root.findAllByProps({ testID: 'progress-photos-locked-curtain' }),
    ).toHaveLength(0);

    await tapTestId(`photo-compare-${PHOTO_A.photo.id}`);
    await tapTestId(`photo-compare-${PHOTO_B.photo.id}`);
    await tap(tProgressPhotos('en', 'progressPhotos.openCompare'));

    // Side-by-side comparison images must be blurred and overlaid
    const beforeImg = root!.root.findByProps({
      testID: 'photo-comparison-before-image',
    });
    const afterImg = root!.root.findByProps({
      testID: 'photo-comparison-after-image',
    });
    expect(beforeImg.props.blurRadius).toBe(24);
    expect(afterImg.props.blurRadius).toBe(24);
    expect(
      root!.root.findAllByProps({ testID: 'photo-comparison-blur-before' }),
    ).toHaveLength(1);
    expect(
      root!.root.findAllByProps({ testID: 'photo-comparison-blur-after' }),
    ).toHaveLength(1);

    // Switch to Slider mode -> images still blurred + slider blur overlay
    await tap(tProgressPhotos('en', 'progressPhotos.compare.mode.SLIDER'));
    expect(
      root!.root.findByProps({ testID: 'photo-comparison-before-image' }).props
        .blurRadius,
    ).toBe(24);
    expect(
      root!.root.findByProps({ testID: 'photo-comparison-after-image' }).props
        .blurRadius,
    ).toBe(24);
    expect(
      root!.root.findAllByProps({ testID: 'photo-comparison-slider-blur' }),
    ).toHaveLength(1);

    // Backgrounding the app must re-lock and exit compare view
    await act(async () => {
      for (const listener of nativeMocks.appStateListeners) {
        listener('background');
      }
    });
    expect(
      root!.root.findAllByProps({ testID: 'progress-photos-locked-curtain' }),
    ).toHaveLength(1);

    // Direct PhotoComparisonView render without discreetMode stays unblurred
    await act(async () => {
      root!.unmount();
    });
    root = undefined;
    await mount(
      React.createElement(PhotoComparisonView, {
        locale: 'en',
        discreetMode: false,
        photoA: PHOTO_A,
        photoB: PHOTO_B,
      }),
    );
    expect(
      root!.root.findByProps({ testID: 'photo-comparison-before-image' }).props
        .blurRadius,
    ).toBe(0);
    expect(
      root!.root.findAllByProps({ testID: 'photo-comparison-blur-before' }),
    ).toHaveLength(0);
  });

  it('UR-7: RunningScreen and GarminRunPanel invalidate ["nutrition"] query scope', () => {
    const runningSrc = readFileSync(
      resolve(__dirname, '../src/features/running/RunningScreen.tsx'),
      'utf8',
    );
    const garminSrc = readFileSync(
      resolve(__dirname, '../src/features/running/GarminRunPanel.tsx'),
      'utf8',
    );
    expect(runningSrc).toContain("['nutrition']");
    expect(garminSrc).toContain("['nutrition']");
  });

  it('UR-8: TodayDashboard recomputes live fasting elapsed/remaining/percent on 30s timer and AppState active', async () => {
    vi.useFakeTimers();
    const startIso = '2026-09-15T00:00:00.000Z';
    const targetEndIso = '2026-09-15T16:00:00.000Z'; // 16h = 960m
    // Start clock at 02:00 (2h elapsed = 120m, 14h remaining, 13%)
    vi.setSystemTime(new Date('2026-09-15T02:00:00.000Z'));

    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      fasting: {
        active: true,
        protocol: '16_8',
        startedAt: startIso,
        targetEndAt: targetEndIso,
        nowIso: '2026-09-15T02:00:00.000Z',
      },
    });

    await mount(
      React.createElement(TodayDashboard, {
        summary,
        locale: 'en',
      }),
    );

    expect(allText()).toContain('2h 00m');
    expect(allText()).toContain('14h 00m');

    // Advance 30 minutes via interval timer (60 ticks of 30s)
    await act(async () => {
      vi.advanceTimersByTime(30 * 60_000);
    });
    expect(allText()).toContain('2h 30m');
    expect(allText()).toContain('13h 30m');

    // Simulate app backgrounded for 2 hours, then returning to 'active'
    vi.setSystemTime(new Date('2026-09-15T04:30:00.000Z'));
    await act(async () => {
      for (const listener of nativeMocks.appStateListeners) {
        listener('active');
      }
    });
    expect(allText()).toContain('4h 30m');
    expect(allText()).toContain('11h 30m');
  });

  it('UR-9: OnboardingFlow in profileMode prefers usePreferences().weightUnit over stale initialProfile.weightUnit', async () => {
    usePreferences.setState({ locale: 'en', weightUnit: 'lb' });

    await mount(
      React.createElement(OnboardingFlow, {
        locale: 'en',
        initialProfile: {
          onboardingCompleted: true,
          weightUnit: 'kg',
          weightKg: 70,
          locale: 'en',
        },
        onComplete: async () => undefined,
      }),
    );

    // profileMode opens summary step (step 5) with weight converted to 'lb' (154.3 lb)
    const text = allText();
    expect(text).toContain('lb');
    expect(text).toContain('154.3');
  });

  it('UR-11: rejects calendar-invalid dates (2026-02-30) in MedicationTrackingView, SideEffectView, and ProgressPhotosView', async () => {
    const onLogDose = vi.fn();
    await mount(
      React.createElement(MedicationTrackingView, {
        locale: 'en',
        defaultDate: '2026-09-15',
        prefs: { enabled: true, nonMedicalAcknowledged: true },
        logs: [],
        onSavePrefs: vi.fn(),
        onLogDose,
        onDeleteDose: vi.fn(),
      }),
    );
    await typeInto(
      tMedication('en', 'medication.dose.nameLabel'),
      'Semaglutide',
    );
    await typeInto(tMedication('en', 'medication.dose.valueLabel'), '0.5');
    await typeInto(
      tMedication('en', 'medication.dose.dateLabel'),
      '2026-02-30',
    );
    await tap(tMedication('en', 'medication.dose.submit'));
    expect(onLogDose).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tMedication('en', 'medication.dose.invalidDate'),
    );

    await act(async () => {
      root!.unmount();
    });
    root = undefined;

    const onLogSideEffect = vi.fn();
    await mount(
      React.createElement(SideEffectView, {
        locale: 'en',
        defaultDate: '2026-09-15',
        enabled: true,
        logs: [],
        onLogSideEffect,
        onDeleteSideEffect: vi.fn(),
      }),
    );
    await typeInto(
      tMedication('en', 'medication.sideEffects.dateLabel'),
      '2026-02-30',
    );
    await tap(tMedication('en', 'medication.sideEffects.submit'));
    expect(onLogSideEffect).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tMedication('en', 'medication.sideEffects.invalidDate'),
    );

    await act(async () => {
      root!.unmount();
    });
    root = undefined;

    const onAddPhoto = vi.fn();
    await mount(
      React.createElement(ProgressPhotosView, {
        locale: 'en',
        defaultDate: '2026-09-15',
        items: [],
        onAddPhoto,
        onDeletePhoto: vi.fn(),
      }),
    );
    await tap(tProgressPhotos('en', 'progressPhotos.add.toggle'));
    await typeInto(
      tProgressPhotos('en', 'progressPhotos.add.dateLabel'),
      '2026-02-30',
    );
    await tapTestId('progress-photo-pick-gallery');
    expect(onAddPhoto).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tProgressPhotos('en', 'progressPhotos.add.invalidDate'),
    );
  });

  it('UR-12: cancelling Progress Photo picker preserves form state; RunLogSheet formats distance cap in mi/km', async () => {
    const onAddPhoto = vi.fn(async () => false);
    const onCapturePhoto = vi.fn(async () => false);
    await mount(
      React.createElement(ProgressPhotosView, {
        locale: 'en',
        defaultDate: '2026-09-15',
        items: [],
        onAddPhoto,
        onCapturePhoto,
        onDeletePhoto: vi.fn(),
      }),
    );

    await tap(tProgressPhotos('en', 'progressPhotos.add.toggle'));
    await tapTestId('photo-add-pose-CUSTOM');
    await typeInto(
      tProgressPhotos('en', 'progressPhotos.add.customPoseLabel'),
      'Post-run flex',
    );
    await typeInto(
      tProgressPhotos('en', 'progressPhotos.add.noteLabel'),
      'Morning light',
    );

    // Gallery cancel -> form stays open with values preserved
    await tapTestId('progress-photo-pick-gallery');
    expect(onAddPhoto).toHaveBeenCalledTimes(1);
    expect(
      findInput(tProgressPhotos('en', 'progressPhotos.add.customPoseLabel'))
        ?.props.value,
    ).toBe('Post-run flex');
    expect(
      findInput(tProgressPhotos('en', 'progressPhotos.add.noteLabel'))?.props
        .value,
    ).toBe('Morning light');

    // Camera cancel -> form still open with values preserved
    await tapTestId('progress-photo-take-camera');
    expect(onCapturePhoto).toHaveBeenCalledTimes(1);
    expect(
      findInput(tProgressPhotos('en', 'progressPhotos.add.noteLabel'))?.props
        .value,
    ).toBe('Morning light');

    // Now test RunLogSheet in mi mode
    await act(async () => {
      root!.unmount();
    });
    root = undefined;

    await mount(
      React.createElement(RunLogSheet, {
        today: '2026-09-15',
        locale: 'en',
        unit: 'mi',
        onClose: vi.fn(),
        onSave: vi.fn(async () => undefined),
      }),
    );

    await typeInto('Minutes', '30');
    await typeInto('Distance (mi) · optional', '400');
    await tap('Save run');

    const text = allText();
    expect(text).toContain('310.7 mi');
    expect(text).not.toContain('500 km');
  });

  it('OPT-5: breaks eager @garmin/fitsdk import chain via garminCode.ts while preserving exact workout codes', () => {
    const codeSrc = readFileSync(
      resolve(__dirname, '../src/features/running/garminCode.ts'),
      'utf8',
    );
    const matchSrc = readFileSync(
      resolve(__dirname, '../src/features/running/garminMatch.ts'),
      'utf8',
    );
    expect(codeSrc).not.toContain('@garmin/fitsdk');
    expect(matchSrc).not.toContain('@garmin/fitsdk');
    expect(matchSrc).not.toContain('./garminWorkout');
    expect(matchSrc).toContain('./garminCode');

    const plan = {
      id: 'run-plan-1234',
      title: 'Tempo 10K',
      date: '2026-09-15',
      kind: 'tempo' as const,
      target: { meters: 10000 },
      warmup: 0,
      cooldown: 0,
      repeats: 1,
      recovery: 0,
    };
    const code = garminWorkoutCode(plan);
    expect(code).toMatch(/^[A-Z0-9]{6}$/);
    expect(code).toBe(legacyGarminWorkoutCode(plan));

    const choice = garminPlanChoices(
      { date: '2026-09-15', workoutName: `Cime ${code} Tempo 10K` },
      { templates: [], plans: [plan], weekly: [] },
      [],
    );
    expect(choice.selected?.id).toBe(plan.id);
  });
});
