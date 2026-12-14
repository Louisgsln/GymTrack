import { renderedText } from './helpers/renderedText';
import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
import { PhotoComparisonView } from '../src/features/progress/PhotoComparisonView';
import { ProgressPhotosView } from '../src/features/progress/ProgressPhotosView';
import { pickProgressPhotoFromCamera } from '../src/features/progress/photoNative';
import { hasExifMetadata } from '../src/services/storageSecurity';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  progressPhotosEn,
  progressPhotosFr,
  tProgressPhotos,
} from '../src/i18n/progressPhotos';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import type { ProgressPhotoItem } from '../src/services/progressPhotos';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEW');
  },
}));

const cameraMocks = vi.hoisted(() => ({
  files: new Map<string, Uint8Array>(),
  requestCameraPermissionsAsync: vi.fn(),
  launchCameraAsync: vi.fn(),
}));

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async (_alg: string, bytes: Uint8Array) =>
    Uint8Array.from([0xab, 0xcd, bytes.length & 0xff, 0x01]).buffer,
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: cameraMocks.requestCameraPermissionsAsync,
  launchCameraAsync: cameraMocks.launchCameraAsync,
  launchImageLibraryAsync: vi.fn(),
  getPendingResultAsync: vi.fn(),
}));

vi.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get exists() {
      return cameraMocks.files.has(this.uri);
    }
    get size() {
      return cameraMocks.files.get(this.uri)?.byteLength ?? 0;
    }
    open() {
      const uri = this.uri;
      return {
        readBytes: async (length: number) =>
          (cameraMocks.files.get(uri) ?? new Uint8Array()).slice(0, length),
        close: () => undefined,
      };
    }
    async write(bytes: Uint8Array) {
      cameraMocks.files.set(this.uri, new Uint8Array(bytes));
    }
    delete() {
      cameraMocks.files.delete(this.uri);
    }
  }
  class Directory {
    create() {
      return undefined;
    }
  }
  return {
    File,
    Directory,
    FileMode: { ReadOnly: 'r' },
    Paths: { document: 'file:///document' },
  };
});

vi.mock('react-native', () => ({
  Image: 'Image',
  PanResponder: {
    create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
  },
  Text: 'Text',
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

const findButton = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((node) => node.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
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

const PHOTO_FRONT_OLD: ProgressPhotoItem = {
  photo: {
    id: '22222222-2222-4222-8222-222222222221',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-07-01T08:00:00.000Z',
    updatedAt: '2026-07-01T08:00:00.000Z',
    diaryDate: '2026-07-01',
    pose: 'FRONT',
    visibility: 'PRIVATE',
    weightKgSnapshot: 82.0,
    note: 'Start of cut',
    mimeType: 'image/jpeg',
    byteSize: 120_000,
    width: 1080,
    height: 1440,
    capturedAt: '2026-07-01T08:00:00.000Z',
    deletedAt: null,
  },
  localUri: 'file:///private/progress-photos/front-old.jpg',
};

const PHOTO_FRONT_NEW: ProgressPhotoItem = {
  photo: {
    id: '22222222-2222-4222-8222-222222222222',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-08-01T08:00:00.000Z',
    updatedAt: '2026-08-01T08:00:00.000Z',
    diaryDate: '2026-08-01',
    pose: 'FRONT',
    visibility: 'PRIVATE',
    weightKgSnapshot: 79.5,
    note: 'Month 1 check-in',
    mimeType: 'image/png',
    byteSize: 150_000,
    width: 1080,
    height: 1440,
    capturedAt: '2026-08-01T08:00:00.000Z',
    deletedAt: null,
  },
  localUri: 'file:///private/progress-photos/front-new.png',
};

const PHOTO_CUSTOM_NO_WEIGHT: ProgressPhotoItem = {
  photo: {
    id: '22222222-2222-4222-8222-222222222223',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: '2026-08-15T08:00:00.000Z',
    updatedAt: '2026-08-15T08:00:00.000Z',
    diaryDate: '2026-08-15',
    pose: 'CUSTOM',
    customPoseLabel: 'Double biceps',
    visibility: 'PRIVATE',
    mimeType: 'image/webp',
    byteSize: 90_000,
    capturedAt: '2026-08-15T08:00:00.000Z',
    deletedAt: null,
  },
  localUri: 'file:///private/progress-photos/custom.webp',
};

describe('Progress Photos i18n parity & messages.ts integration', () => {
  it('maintains 100% FR/EN parity, progressPhotos.* prefix, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(
      progressPhotosFr,
    ).sort() as (keyof typeof progressPhotosFr)[];
    const enKeys = Object.keys(progressPhotosEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(25);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;

    for (const key of frKeys) {
      expect(key.startsWith('progressPhotos.')).toBe(true);
      expect(progressPhotosFr[key].trim().length).toBeGreaterThan(0);
      expect(progressPhotosEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(progressPhotosFr[key]);
      expect(baseEnMap[key]).toBe(progressPhotosEn[key]);
    }

    expect(
      tProgressPhotos('fr', 'progressPhotos.compare.daysElapsed', { days: 31 }),
    ).toBe('31 jours d’écart');
    expect(
      tProgressPhotos('en', 'progressPhotos.compare.daysElapsed', { days: 31 }),
    ).toBe('31 days elapsed');
  });
});

describe('ProgressPhotosView UI', () => {
  it('renders explicit Privé/Private lock badge and filters photos by pose', async () => {
    const onAddPhoto = vi.fn();
    const onDeletePhoto = vi.fn();

    await mount(
      <ProgressPhotosView
        locale="fr"
        defaultDate="2026-09-05"
        items={[PHOTO_CUSTOM_NO_WEIGHT, PHOTO_FRONT_NEW, PHOTO_FRONT_OLD]}
        onAddPhoto={onAddPhoto}
        onDeletePhoto={onDeletePhoto}
      />,
    );

    expect(allText()).toContain(
      progressPhotosFr['progressPhotos.privacyBadge'],
    );
    expect(allText()).toContain(progressPhotosFr['progressPhotos.privacyNote']);
    expect(allText()).toContain('Double biceps');
    expect(allText()).toContain('2026-07-01');

    // Filter to CUSTOM
    await tap(progressPhotosFr['progressPhotos.pose.CUSTOM']);
    expect(allText()).toContain('Double biceps');
    expect(allText()).not.toContain('Start of cut');

    // Filter to BACK (empty state)
    await tap(progressPhotosFr['progressPhotos.pose.BACK']);
    expect(allText()).toContain(progressPhotosFr['progressPhotos.empty']);

    // Filter back to ALL
    await tap(progressPhotosFr['progressPhotos.filter.ALL']);
    expect(allText()).toContain('Start of cut');
  });

  it('validates and submits the add photo form with pose, date, optional weight & note', async () => {
    const onAddPhoto = vi.fn();
    const onDeletePhoto = vi.fn();

    await mount(
      <ProgressPhotosView
        locale="en"
        weightUnit="kg"
        defaultDate="2026-09-05"
        items={[]}
        onAddPhoto={onAddPhoto}
        onDeletePhoto={onDeletePhoto}
      />,
    );

    expect(allText()).toContain(
      progressPhotosEn['progressPhotos.privacyBadge'],
    );

    await tap(progressPhotosEn['progressPhotos.add.toggle']);

    // Invalid date blocks submit
    await typeInto(
      progressPhotosEn['progressPhotos.add.dateLabel'],
      'bad-date',
    );
    await tap(progressPhotosEn['progressPhotos.add.pickAndSave']);
    expect(allText()).toContain(
      progressPhotosEn['progressPhotos.add.invalidDate'],
    );
    expect(onAddPhoto).not.toHaveBeenCalled();

    // Select CUSTOM pose and provide valid date, weight, custom pose label & note
    await tap(
      `${progressPhotosEn['progressPhotos.add.poseLabel']}: ${progressPhotosEn['progressPhotos.pose.CUSTOM']}`,
    );
    await typeInto(
      progressPhotosEn['progressPhotos.add.customPoseLabel'],
      'Lat spread',
    );
    await typeInto(
      progressPhotosEn['progressPhotos.add.dateLabel'],
      '2026-09-05',
    );
    await typeInto(
      tProgressPhotos('en', 'progressPhotos.add.weightLabel', { unit: 'kg' }),
      '76.8',
    );
    await typeInto(
      progressPhotosEn['progressPhotos.add.noteLabel'],
      'Post-workout check',
    );

    await tap(progressPhotosEn['progressPhotos.add.pickAndSave']);
    expect(onAddPhoto).toHaveBeenCalledTimes(1);
    expect(onAddPhoto).toHaveBeenCalledWith({
      diaryDate: '2026-09-05',
      pose: 'CUSTOM',
      customPoseLabel: 'Lat spread',
      weightKgSnapshot: 76.8,
      note: 'Post-workout check',
    });
  });

  it('requires two-step delete confirmation before calling onDeletePhoto', async () => {
    const onAddPhoto = vi.fn();
    const onDeletePhoto = vi.fn();

    await mount(
      <ProgressPhotosView
        locale="en"
        defaultDate="2026-09-05"
        items={[PHOTO_FRONT_OLD]}
        onAddPhoto={onAddPhoto}
        onDeletePhoto={onDeletePhoto}
      />,
    );

    // Visible button label is clean (no concatenated date)
    expect(allText()).not.toContain(
      `${progressPhotosEn['progressPhotos.delete.request']} · 2026-07-01`,
    );

    // Step 1: Request delete -> does not delete yet
    await tap(
      `${progressPhotosEn['progressPhotos.delete.request']} · 2026-07-01`,
    );
    expect(onDeletePhoto).not.toHaveBeenCalled();
    expect(allText()).toContain(
      progressPhotosEn['progressPhotos.delete.confirmPrompt'],
    );

    // Cancel aborts deletion
    await tap(progressPhotosEn['progressPhotos.delete.cancel']);
    expect(onDeletePhoto).not.toHaveBeenCalled();
    expect(allText()).not.toContain(
      progressPhotosEn['progressPhotos.delete.confirmPrompt'],
    );

    // Request again and confirm
    await tap(
      `${progressPhotosEn['progressPhotos.delete.request']} · 2026-07-01`,
    );
    await tap(progressPhotosEn['progressPhotos.delete.confirm']);
    expect(onDeletePhoto).toHaveBeenCalledTimes(1);
    expect(onDeletePhoto).toHaveBeenCalledWith(PHOTO_FRONT_OLD.photo.id);

    // Async delete failure shows error alert
    onDeletePhoto.mockRejectedValueOnce(new Error('DELETE_FAILED'));
    await tap(
      `${progressPhotosEn['progressPhotos.delete.request']} · 2026-07-01`,
    );
    await tap(progressPhotosEn['progressPhotos.delete.confirm']);
    expect(allText()).toContain(progressPhotosEn['progressPhotos.add.error']);
  });

  it('selects 2 photos and launches PhotoComparisonView then returns to gallery', async () => {
    await mount(
      <ProgressPhotosView
        locale="en"
        defaultDate="2026-09-05"
        items={[PHOTO_FRONT_NEW, PHOTO_FRONT_OLD]}
        onAddPhoto={vi.fn()}
        onDeletePhoto={vi.fn()}
      />,
    );

    expect(
      findButton(progressPhotosEn['progressPhotos.openCompare']),
    ).toBeUndefined();

    await tap(
      `${progressPhotosEn['progressPhotos.selectForCompare']} · 2026-08-01`,
    );
    await tap(
      `${progressPhotosEn['progressPhotos.selectForCompare']} · 2026-07-01`,
    );
    await tap(progressPhotosEn['progressPhotos.openCompare']);

    expect(allText()).toContain(
      progressPhotosEn['progressPhotos.compare.title'],
    );
    expect(allText()).toContain('2026-07-01 → 2026-08-01');
    expect(allText()).toContain('31 days elapsed');
    expect(allText()).toContain('-2.5 kg');

    await tap(progressPhotosEn['progressPhotos.compare.close']);
    expect(allText()).toContain(progressPhotosEn['progressPhotos.title']);
  });

  it('exposes Take photo button beside Gallery and quick date shortcuts (>= 44pt)', async () => {
    const onAddPhoto = vi.fn();
    const onCapturePhoto = vi.fn();

    await mount(
      <ProgressPhotosView
        locale="fr"
        defaultDate="2026-09-05"
        items={[]}
        onAddPhoto={onAddPhoto}
        onCapturePhoto={onCapturePhoto}
        onDeletePhoto={vi.fn()}
      />,
    );

    await tap(progressPhotosFr['progressPhotos.add.toggle']);
    expect(allText()).toContain('Prendre une photo');
    expect(allText()).toContain('Galerie');

    // Quick date shortcut "Hier" sets 2026-09-04
    const yesterdayBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'photo-date-yesterday',
    );
    expect(yesterdayBtn).toBeDefined();
    const yStyle =
      typeof yesterdayBtn!.props.style === 'function'
        ? yesterdayBtn!.props.style({ pressed: false })
        : yesterdayBtn!.props.style;
    expect(yStyle).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await yesterdayBtn!.props.onPress();
    });

    await tap(progressPhotosFr['progressPhotos.add.takePhoto']);
    expect(onCapturePhoto).toHaveBeenCalledTimes(1);
    expect(onCapturePhoto).toHaveBeenCalledWith(
      expect.objectContaining({
        diaryDate: '2026-09-04',
        pose: 'FRONT',
      }),
    );
    expect(onAddPhoto).not.toHaveBeenCalled();
  });
});

describe('pickProgressPhotoFromCamera (photoNative.ts)', () => {
  it('requests camera permission, launches camera, and handles denied/canceled states', async () => {
    await expect(
      pickProgressPhotoFromCamera({
        requestCameraPermissions: async () => ({ granted: false }),
        launchCamera: vi.fn(),
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_PICKER_FAILED' });

    const launchCanceled = vi.fn().mockResolvedValue({
      canceled: true,
      assets: null,
    });
    expect(
      await pickProgressPhotoFromCamera({
        requestCameraPermissions: async () => ({ granted: true }),
        launchCamera: launchCanceled,
      }),
    ).toBeNull();

    const launchOk = vi.fn().mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///camera/front.jpg',
          type: 'image',
          width: 1080,
          height: 1920,
          exif: { GPSLatitude: 48.85 },
        },
      ],
    });
    const captured = await pickProgressPhotoFromCamera({
      requestCameraPermissions: async () => ({ granted: true }),
      launchCamera: launchOk,
    });
    expect(captured).toEqual({
      uri: 'file:///camera/front.jpg',
      width: 1080,
      height: 1920,
    });
    expect(launchOk).toHaveBeenCalledWith({
      mediaTypes: ['images'],
      allowsEditing: false,
      exif: false,
      base64: false,
    });

    // Strips EXIF metadata when captured JPEG exists on disk
    const jpegWithExif = Uint8Array.from([
      0xff,
      0xd8, // SOI
      0xff,
      0xe1,
      0x00,
      0x0e,
      0x45,
      0x78,
      0x69,
      0x66,
      0x00,
      0x00,
      0x47,
      0x50,
      0x53,
      0x21,
      0x48,
      0x49, // APP1 EXIF GPS
      0xff,
      0xda,
      0x00,
      0x04,
      0x11,
      0x22, // SOS
      0xff,
      0xd9, // EOI
    ]);
    expect(hasExifMetadata(jpegWithExif, 'image/jpeg')).toBe(true);
    cameraMocks.files.set('file:///camera/exif.jpg', jpegWithExif);
    cameraMocks.requestCameraPermissionsAsync.mockResolvedValueOnce({
      granted: true,
    });
    cameraMocks.launchCameraAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: 'file:///camera/exif.jpg',
          type: 'image',
          width: 1080,
          height: 1440,
        },
      ],
    });
    const sanitized = await pickProgressPhotoFromCamera();
    expect(sanitized?.mimeType).toBe('image/jpeg');
    const persisted = cameraMocks.files.get('file:///camera/exif.jpg')!;
    expect(hasExifMetadata(persisted, 'image/jpeg')).toBe(false);
    expect(persisted.byteLength).toBeLessThan(jpegWithExif.byteLength);
    cameraMocks.files.clear();
  });
});

describe('PhotoComparisonView UI', () => {
  it('supports SIDE_BY_SIDE and SLIDER (0-100%) modes with dates, days elapsed, and weight delta', async () => {
    await mount(
      <PhotoComparisonView
        locale="en"
        weightUnit="kg"
        photoA={PHOTO_FRONT_NEW}
        photoB={PHOTO_FRONT_OLD}
      />,
    );

    // Chronological ordering & metrics in SIDE_BY_SIDE mode
    expect(allText()).toContain(
      progressPhotosEn['progressPhotos.privacyBadge'],
    );
    expect(allText()).toContain('2026-07-01 → 2026-08-01 · 31 days elapsed');
    expect(allText()).toContain('Weight change: -2.5 kg');
    expect(nodes('Image')).toHaveLength(2);

    // Switch to SLIDER mode
    await tap(progressPhotosEn['progressPhotos.compare.mode.SLIDER']);
    expect(allText()).toContain('Slider split: 50%');

    const getOverlayWidth = () => {
      const overlay = root!.root.find(
        (node) => node.props.testID === 'photo-comparison-slider-overlay',
      );
      const styleArray = Array.isArray(overlay.props.style)
        ? overlay.props.style
        : [overlay.props.style];
      const widthEntry = styleArray.find(
        (entry: Record<string, unknown> | undefined) =>
          entry && 'width' in entry,
      );
      return widthEntry?.width;
    };

    expect(getOverlayWidth()).toBe('50%');

    // Measuring stage sets fixed parent width on Before image to clip without squashing
    const stage = root!.root.find(
      (node) => node.props.testID === 'photo-comparison-slider-stage',
    );
    await act(async () => {
      stage.props.onLayout({ nativeEvent: { layout: { width: 320 } } });
    });
    const beforeImg = root!.root.find(
      (node) => node.props.testID === 'photo-comparison-before-image',
    );
    const beforeStyleArray = Array.isArray(beforeImg.props.style)
      ? beforeImg.props.style
      : [beforeImg.props.style];
    expect(beforeStyleArray).toEqual(
      expect.arrayContaining([expect.objectContaining({ width: 320 })]),
    );

    // Dragging via PanResponder smoothly updates sliderPercent
    await act(async () => {
      stage.props.onPanResponderGrant({ nativeEvent: { locationX: 160 } });
      stage.props.onPanResponderMove({}, { dx: 64 });
    });
    expect(allText()).toContain('Slider split: 70%');
    expect(getOverlayWidth()).toBe('70%');

    // Reset to 50% and test step +10% / -10%
    await tap(
      tProgressPhotos('en', 'progressPhotos.compare.sliderPreset', {
        percent: 50,
      }),
    );

    // Step +10% and -10%
    await tap(progressPhotosEn['progressPhotos.compare.sliderIncrease']);
    expect(allText()).toContain('Slider split: 60%');
    expect(getOverlayWidth()).toBe('60%');

    await tap(progressPhotosEn['progressPhotos.compare.sliderDecrease']);
    expect(allText()).toContain('Slider split: 50%');

    // Jump to 0% and 100% bounds
    await tap(
      tProgressPhotos('en', 'progressPhotos.compare.sliderPreset', {
        percent: 0,
      }),
    );
    expect(allText()).toContain('Slider split: 0%');
    expect(getOverlayWidth()).toBe('0%');
    expect(
      findButton(progressPhotosEn['progressPhotos.compare.sliderDecrease'])
        ?.props.disabled,
    ).toBe(true);

    await tap(
      tProgressPhotos('en', 'progressPhotos.compare.sliderPreset', {
        percent: 100,
      }),
    );
    expect(allText()).toContain('Slider split: 100%');
    expect(getOverlayWidth()).toBe('100%');
    expect(
      findButton(progressPhotosEn['progressPhotos.compare.sliderIncrease'])
        ?.props.disabled,
    ).toBe(true);

    // Preset chips meet WCAG >= 44pt
    const preset50 = findButton(
      tProgressPhotos('en', 'progressPhotos.compare.sliderPreset', {
        percent: 50,
      }),
    );
    expect(preset50?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
  });

  it('displays honest unavailable weight message when either snapshot is missing', async () => {
    await mount(
      <PhotoComparisonView
        locale="fr"
        photoA={PHOTO_FRONT_OLD}
        photoB={PHOTO_CUSTOM_NO_WEIGHT}
      />,
    );

    expect(allText()).toContain(
      progressPhotosFr['progressPhotos.compare.weightUnavailable'],
    );
    expect(allText()).toContain('45 jours d’écart');
  });
});

describe('P2-13: ProgressPhotosView pre-filled latestWeightKg, Discreet Blur Mode & Private Lock', () => {
  it('pre-fills defaultWeightKg (kg & lb), blurs thumbnails in discreet mode, and locks/unlocks private gallery', async () => {
    const onAddPhoto = vi.fn();
    const onAuthenticateUnlock = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await mount(
      <ProgressPhotosView
        locale="fr"
        weightUnit="kg"
        defaultDate="2026-09-05"
        defaultWeightKg={78.4}
        items={[PHOTO_FRONT_OLD]}
        onAuthenticateUnlock={onAuthenticateUnlock}
        onAddPhoto={onAddPhoto}
        onDeletePhoto={vi.fn()}
      />,
    );

    // Pre-filled weight submits cleanly without manual re-entry
    await tap(progressPhotosFr['progressPhotos.add.toggle']);
    const weightField = findInput(
      tProgressPhotos('fr', 'progressPhotos.add.weightLabel', { unit: 'kg' }),
    );
    expect(weightField?.props.value).toBe('78.4');
    await tap(progressPhotosFr['progressPhotos.add.pickAndSave']);
    expect(onAddPhoto).toHaveBeenCalledWith(
      expect.objectContaining({ weightKgSnapshot: 78.4 }),
    );

    // Discreet mode blurs image thumbnails and displays discreet overlay
    const imgBefore = root!.root.findByProps({
      testID: `photo-image-${PHOTO_FRONT_OLD.photo.id}`,
    });
    expect(imgBefore.props.blurRadius).toBe(0);

    await tap('Mode discret (flouter)');
    const imgAfter = root!.root.findByProps({
      testID: `photo-image-${PHOTO_FRONT_OLD.photo.id}`,
    });
    expect(imgAfter.props.blurRadius).toBe(24);
    expect(allText()).toContain('Mode discret actif · Photo floutée');

    // Lock private access hides gallery behind curtain
    await tap('Verrouiller l’accès privé');
    expect(
      root!.root.findAllByProps({ testID: 'progress-photos-locked-curtain' }),
    ).toHaveLength(1);
    expect(nodes('Image')).toHaveLength(0);

    // Failed unlock keeps photos locked and surfaces alert
    const unlockCta = root!.root.findByProps({
      testID: 'progress-photos-unlock-cta',
    });
    await act(async () => {
      await unlockCta.props.onPress();
    });
    expect(onAuthenticateUnlock).toHaveBeenCalledTimes(1);
    expect(nodes('Image')).toHaveLength(0);
    expect(allText()).toContain('Déverrouillage annulé');

    // Successful unlock restores gallery
    await act(async () => {
      await unlockCta.props.onPress();
    });
    expect(onAuthenticateUnlock).toHaveBeenCalledTimes(2);
    expect(nodes('Image')).toHaveLength(1);
  });

  it('wires latestWeightKg from BoundProgressView into ProgressPhotosView', async () => {
    usePreferences.setState({ locale: 'fr', weightUnit: 'kg' });
    const sys = await setup();
    const qc = createLocalQueryClient();

    try {
      await sys.healthProgress.logWeight({
        diaryDate: '2026-09-05',
        weightKg: 81.2,
      });

      await mount(
        <QueryClientProvider client={qc}>
          <BoundProgressView
            referenceDate="2026-09-05"
            initialTab="PHOTOS"
            healthProgress={sys.healthProgress}
            planningPhotos={sys.planningPhotos}
          />
        </QueryClientProvider>,
      );
      for (let i = 0; i < 5; i += 1) {
        await act(async () => {
          await new Promise((r) => setTimeout(r, 10));
        });
      }

      await tap(progressPhotosFr['progressPhotos.add.toggle']);
      const weightField = findInput(
        tProgressPhotos('fr', 'progressPhotos.add.weightLabel', { unit: 'kg' }),
      );
      expect(weightField?.props.value).toBe('81.2');
    } finally {
      qc.clear();
      sys.close();
    }
  });
});
