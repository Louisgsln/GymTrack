import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { BoundAccountView } from '../src/features/auth/ConnectedAccountView';
import { BoundTodayView } from '../src/features/today/ConnectedTodayView';
import { TodayDashboard } from '../src/features/today/TodayDashboard';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
import { ProgressOverview } from '../src/features/progress/ProgressOverview';
import { BoundDiaryView } from '../src/features/nutrition/ConnectedDiaryView';
import { DiaryView } from '../src/features/nutrition/DiaryView';
import { fr } from '../src/i18n/messages';
import { progressPhotosFr } from '../src/i18n/progressPhotos';
import { todayFr } from '../src/i18n/today';
import { usePreferences } from '../src/store/preferences';
import type { ProgressPhotoSource } from '../src/services/progressPhotos';
import type { PlanningPhotosServices } from '../src/services/planningPhotos';
import { setup } from './helpers/database';

const mockState = vi.hoisted(() => ({
  pickProgressPhotoFromCamera: vi.fn<() => Promise<ProgressPhotoSource | null>>(
    async () => null,
  ),
  routerNavigate: vi.fn(),
  routerPush: vi.fn(),
}));

vi.mock('react-native', async () => ({
  ...(await import('./helpers/nativeSwipe')),
  Platform: { OS: 'android' },
  BackHandler: {
    addEventListener: () => ({ remove: () => undefined }),
  },
  Text: 'Text',
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StatusBar: 'StatusBar',
  StyleSheet: {
    create: (v: unknown) => v,
    hairlineWidth: 1,
    absoluteFill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  },
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({
    width: 390,
    height: 844,
    fontScale: 1,
    scale: 3,
  }),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

vi.mock('react-native-svg', () => ({
  SvgXml: 'SvgXml',
  Svg: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
  G: 'G',
  Line: 'Line',
  Rect: 'Rect',
}));

vi.mock('expo-router', () => ({
  Redirect: (props: Record<string, unknown>) =>
    React.createElement('Redirect', props),
  router: {
    navigate: mockState.routerNavigate,
    push: mockState.routerPush,
  },
}));

vi.mock('../src/features/progress/photoNative', () => ({
  pickProgressPhotoFromCamera: mockState.pickProgressPhotoFromCamera,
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
  usePreferences.setState({ locale: 'fr', theme: 'light', weightUnit: 'kg' });
  vi.clearAllMocks();
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
});

async function flush(ticks = 5) {
  for (let i = 0; i < ticks; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function waitFor(predicate: () => boolean, label: string) {
  for (let i = 0; i < 60; i++) {
    if (predicate()) return;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
  throw new Error(`Timed out waiting for: ${label}`);
}

describe('Sprint 3 inter-module integration', () => {
  it('renders SkeletonDashboard while BoundTodayView is pending and forwards SCAN_BARCODE from QuickActionSheet', async () => {
    const s = await setup();
    try {
      const onScanBarcode = vi.fn();
      let resolveState!: (
        value: Awaited<ReturnType<typeof s.training.state>>,
      ) => void;
      const pendingState = new Promise<
        Awaited<ReturnType<typeof s.training.state>>
      >((resolve) => {
        resolveState = resolve;
      });
      const realState = await s.training.state();
      const stateSpy = vi
        .spyOn(s.training, 'state')
        .mockImplementationOnce(() => pendingState);

      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundTodayView
              todayDate="2026-09-10"
              healthProgress={s.healthProgress}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              training={s.training}
              onScanBarcode={onScanBarcode}
            />
          </QueryClientProvider>,
        );
      });

      const skeleton = root!.root.findAll(
        (n) => n.props?.testID === 'today-dashboard-skeleton',
      );
      expect(skeleton.length).toBeGreaterThan(0);

      await act(async () => {
        resolveState(realState);
      });
      await waitFor(
        () =>
          root!.root.findAll((n) => n.props?.testID === 'today-dashboard-root')
            .length > 0,
        'TodayDashboard loaded after skeleton',
      );
      stateSpy.mockRestore();

      const quickAddBtn = root!.root.find(
        (n) =>
          String(n.type) === 'Pressable' &&
          n.props?.accessibilityLabel === todayFr['today.quickAddButton'],
      );
      await act(async () => {
        quickAddBtn.props.onPress();
      });
      await flush(2);

      const scanBarcodeRow = root!.root.find(
        (n) => n.props?.testID === 'quick-action-SCAN_BARCODE',
      );
      await act(async () => {
        scanBarcodeRow.props.onPress();
      });
      expect(onScanBarcode).toHaveBeenCalledTimes(1);
    } finally {
      s.close();
    }
  });

  it('updates mounted Today and Progress when logging, copying and deleting diary entries across days', async () => {
    const s = await setup();
    try {
      const today = '2026-09-10';
      const yesterday = '2026-09-09';
      const [slot] = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundTodayView
              todayDate={today}
              healthProgress={s.healthProgress}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              training={s.training}
            />
            <BoundProgressView
              referenceDate={today}
              healthProgress={s.healthProgress}
            />
            <BoundDiaryView
              todayDate={today}
              initialDate={yesterday}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
            />
          </QueryClientProvider>,
        );
      });
      const weightKey = ['today', s.healthProgress.ownerId, today, 'weight'];
      await waitFor(
        () =>
          root!.root.findAllByType(DiaryView).length > 0 &&
          root!.root.findAllByType(ProgressOverview).length > 0 &&
          !!root!.root.findByType(TodayDashboard).props.summary &&
          client.getQueryState(weightKey)?.status === 'success',
        'all three tabs mounted',
      );
      const diary = () => root!.root.findByType(DiaryView).props;
      const nutrition = () =>
        root!.root.findByType(TodayDashboard).props.summary.nutrition;
      const overview = () =>
        root!.root.findByType(ProgressOverview).props.overview;
      const reads = client.getQueryState(weightKey)?.dataUpdateCount;
      expect(reads).toBe(1);
      expect(nutrition().entryCount).toBe(0);
      expect(overview().loggedNutritionDaysPeriod).toBe(0);
      await act(async () => {
        await diary().onQuickAdd({
          diaryDate: yesterday,
          mealSlotId: slot!.id,
          meal: slot!.label,
          name: 'Yaourt',
          nutrients: {
            energy_kcal: { value: 123, unit: 'kcal' },
            protein: { value: 7, unit: 'g' },
          },
        });
      });
      await waitFor(
        () => overview().averageCaloriesPeriod === 123,
        'past entry in Progress',
      );
      expect(nutrition().entryCount).toBe(0);
      await act(async () => {
        await diary().onCopyMeal(slot!.id, today);
      });
      await waitFor(
        () =>
          nutrition().caloriesConsumed === 123 &&
          overview().loggedNutritionDaysPeriod === 2,
        'copied meal in Today and Progress',
      );
      expect(nutrition().proteinG).toBe(7);
      await act(async () => diary().onChangeDate(today));
      await waitFor(
        () =>
          root!.root.findAllByType(DiaryView)[0]?.props.entries[0]
            ?.diaryDate === today,
        'today in Diary',
      );
      await act(async () => {
        await diary().onDeleteEntry(diary().entries[0].id);
      });
      await waitFor(
        () =>
          nutrition().entryCount === 0 &&
          overview().loggedNutritionDaysPeriod === 1,
        'deleted copy removed from Today and Progress',
      );
      expect(client.getQueryState(weightKey)?.dataUpdateCount).toBe(reads);
    } finally {
      s.close();
    }
  });

  it('propagates saved profile targets and allergen additions and removals to open tabs', async () => {
    const s = await setup();
    try {
      const today = '2026-09-10';
      await s.authSync.completeOnboarding({ weightKg: 80, targetWeightKg: 75 });
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundTodayView
              todayDate={today}
              healthProgress={s.healthProgress}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              training={s.training}
            />
            <BoundDiaryView
              todayDate={today}
              authSync={s.authSync}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
            />
            <BoundAccountView
              authSync={s.authSync}
              initialSection="onboarding"
              sectionOnly
              locale="fr"
              nowDate={today}
            />
          </QueryClientProvider>,
        );
      });
      const target = () =>
        root!.root.findByType(TodayDashboard).props.weightProgress?.targetKg;
      const allergens = () =>
        root!.root.findByType(DiaryView).props.userAllergens;
      await waitFor(
        () =>
          root!.root.findAllByProps({ testID: 'sport-profile' }).length > 0 &&
          root!.root.findAllByType(DiaryView).length > 0 &&
          client.getQueryState(['nutrition', 'userAllergens', s.ownerId])
            ?.status === 'success' &&
          target() === 75,
        'profile and dashboards loaded',
      );
      const press = async (testID: string) => {
        const button = root!.root.find(
          (n) => String(n.type) === 'Pressable' && n.props.testID === testID,
        );
        await act(async () => button.props.onPress());
      };
      await press('onboarding-edit-1');
      const input = root!.root.find(
        (n) =>
          String(n.type) === 'TextInput' &&
          n.props.accessibilityLabel === 'Poids cible (kg)',
      );
      await act(async () => input.props.onChangeText('72'));
      await press('onboarding-next');
      await waitFor(() => target() === 72, 'updated target weight on Today');
      expect(allergens()).toBeUndefined();
      for (const selected of [true, false]) {
        await press('onboarding-edit-4');
        const milk = root!.root.find(
          (n) =>
            String(n.type) === 'Pressable' &&
            n.props.accessibilityLabel === 'Lait',
        );
        await act(async () => milk.props.onPress());
        await press('onboarding-next');
        await waitFor(
          () => Boolean(allergens()?.includes('milk')) === selected,
          'updated milk selection in Diary',
        );
      }
    } finally {
      s.close();
    }
  });

  it('only reads private photos on opening Photos and refreshes the album after capture', async () => {
    const s = await setup();
    try {
      const addProgressPhoto = vi.fn(async () => ({
        photo: {
          id: 'photo-cam-1',
          ownerId: s.healthProgress.ownerId,
          diaryDate: '2026-09-10',
          pose: 'FRONT' as const,
          visibility: 'PRIVATE' as const,
          mimeType: 'image/jpeg' as const,
          byteSize: 2048,
          localFileId: 'photo-cam-1',
          capturedAt: '2026-09-10T10:00:00.000Z',
          createdAt: '2026-09-10T10:00:00.000Z',
          updatedAt: '2026-09-10T10:00:00.000Z',
          deletedAt: null,
        },
        localUri: 'file:///docs/progress-photos/photo-cam-1.jpg',
      }));
      const listProgressPhotos = vi.fn(async () => []);
      const fakePlanningPhotos = {
        ownerId: s.healthProgress.ownerId,
        progressPhotos: {
          listProgressPhotos,
          addProgressPhoto,
          pickAndAddProgressPhoto: vi.fn(async () => null),
          deleteProgressPhoto: vi.fn(async () => undefined),
        },
      } as unknown as PlanningPhotosServices;

      const cameraSource: ProgressPhotoSource = {
        uri: 'file:///cache/camera-shot.jpg',
        mimeType: 'image/jpeg',
        byteSize: 2048,
        width: 1080,
        height: 1440,
      };
      mockState.pickProgressPhotoFromCamera.mockResolvedValueOnce(cameraSource);

      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundProgressView
              referenceDate="2026-09-10"
              healthProgress={s.healthProgress}
              planningPhotos={fakePlanningPhotos}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () => root!.root.findAllByType(ProgressOverview).length > 0,
        'Progress overview',
      );
      expect(listProgressPhotos).not.toHaveBeenCalled();
      const photos = root!.root.find(
        (n) =>
          String(n.type) === 'Pressable' &&
          n.props.accessibilityLabel === fr.progressSubPhotos,
      );
      await act(async () => photos.props.onPress());
      await waitFor(
        () =>
          root!.root.findAll(
            (n) =>
              String(n.type) === 'Pressable' &&
              n.props?.accessibilityLabel ===
                progressPhotosFr['progressPhotos.add.toggle'],
          ).length > 0,
        'ProgressPhotosView add toggle rendered',
      );
      expect(listProgressPhotos).toHaveBeenCalledTimes(1);

      const openFormBtn = root!.root.find(
        (n) =>
          String(n.type) === 'Pressable' &&
          n.props?.accessibilityLabel ===
            progressPhotosFr['progressPhotos.add.toggle'],
      );
      await act(async () => {
        openFormBtn.props.onPress();
      });
      await flush(2);

      const takeCameraBtn = root!.root.find(
        (n) => n.props?.testID === 'progress-photo-take-camera',
      );
      const callsBefore = listProgressPhotos.mock.calls.length;
      await act(async () => {
        await takeCameraBtn.props.onPress();
      });
      await flush(5);

      expect(mockState.pickProgressPhotoFromCamera).toHaveBeenCalledTimes(1);
      expect(addProgressPhoto).toHaveBeenCalledWith({
        diaryDate: '2026-09-10',
        pose: 'FRONT',
        customPoseLabel: undefined,
        weightKgSnapshot: undefined,
        note: undefined,
        source: cameraSource,
      });
      await waitFor(
        () => listProgressPhotos.mock.calls.length > callsBefore,
        'progress-photos query invalidated after camera capture',
      );

      // Cancelled camera capture does not call addProgressPhoto
      mockState.pickProgressPhotoFromCamera.mockResolvedValueOnce(null);
      await act(async () => {
        openFormBtn.props.onPress();
      });
      await flush(2);
      const takeCameraBtn2 = root!.root.find(
        (n) => n.props?.testID === 'progress-photo-take-camera',
      );
      await act(async () => {
        await takeCameraBtn2.props.onPress();
      });
      await flush(3);
      expect(addProgressPhoto).toHaveBeenCalledTimes(1);
    } finally {
      s.close();
    }
  });

  it('opens the FoodSearch scanner from the barcode route without a journal shortcut', async () => {
    const s = await setup();
    try {
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              initialAction="barcode"
              todayDate="2026-09-10"
              initialDate="2026-09-10"
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () =>
          root!.root.findAll(
            (n) => String(n.type) === 'Modal' && n.props?.visible === true,
          ).length > 0,
        'Barcode route opens the scanner',
      );
    } finally {
      s.close();
    }
  });
});
