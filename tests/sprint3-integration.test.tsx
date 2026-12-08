import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { BoundTodayView } from '../src/features/today/ConnectedTodayView';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
import { BoundDiaryView } from '../src/features/nutrition/ConnectedDiaryView';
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

vi.mock('react-native', () => ({
  BackHandler: {
    addEventListener: () => ({ remove: () => undefined }),
  },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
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

  it('wires BoundProgressView onCapturePhoto to pickProgressPhotoFromCamera and addProgressPhoto', async () => {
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
              initialTab="PHOTOS"
              healthProgress={s.healthProgress}
              planningPhotos={fakePlanningPhotos}
            />
          </QueryClientProvider>,
        );
      });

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

  it('wires BoundDiaryView + DiaryView diary-scan-barcode end-to-end into FoodSearch scanner', async () => {
    const s = await setup();
    try {
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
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
          root!.root.findAll((n) => n.props?.testID === 'diary-scan-barcode')
            .length > 0,
        'DiaryView 1-tap scan-barcode button rendered',
      );

      const scanBtn = root!.root.find(
        (n) => n.props?.testID === 'diary-scan-barcode',
      );
      await act(async () => {
        scanBtn.props.onPress();
      });
      await flush(4);

      const scannerModal = root!.root.findAll(
        (n) => String(n.type) === 'Modal' && n.props?.visible === true,
      );
      expect(scannerModal.length).toBeGreaterThan(0);
    } finally {
      s.close();
    }
  });
});
