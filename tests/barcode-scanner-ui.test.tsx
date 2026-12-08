import { renderedText } from './helpers/renderedText';
import React, { useState } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  CameraView as ExpoCameraViewType,
  PermissionResponse,
  useCameraPermissions as ExpoUseCameraPermissionsType,
} from 'expo-camera';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  barcodeCameraEn,
  barcodeCameraFr,
  tBarcodeCamera,
} from '../src/i18n/barcodeCamera';
import {
  BarcodeScannerModal,
  SUPPORTED_BARCODE_TYPES,
  UNAVAILABLE_CAMERA_ADAPTER,
  createExpoCameraAdapter,
  type BarcodeCameraAdapter,
  type CameraPermissionState,
  type CameraPreviewAdapterProps,
} from '../src/features/nutrition/BarcodeScannerModal';
import { FoodSearch } from '../src/features/nutrition/FoodSearch';
import type { CanonicalFoodItem } from '../src/types/nutrition';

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

interface MockCameraHarness {
  adapter: BarcodeCameraAdapter;
  requestSpy: ReturnType<typeof vi.fn<() => Promise<CameraPermissionState>>>;
  getLastPreviewProps: () => CameraPreviewAdapterProps | undefined;
  getPreviewRenderCount: () => number;
}

function createMockCameraHarness(options: {
  initialStatus: CameraPermissionState;
  requestResult?: CameraPermissionState;
  canAskAgain?: boolean;
  isAvailable?: boolean;
}): MockCameraHarness {
  let lastPreviewProps: CameraPreviewAdapterProps | undefined;
  let previewRenderCount = 0;

  const requestSpy = vi.fn<() => Promise<CameraPermissionState>>(
    async () => options.requestResult ?? 'granted',
  );

  function usePermission() {
    const [status, setStatus] = useState<CameraPermissionState>(
      options.initialStatus,
    );
    return {
      status,
      canAskAgain: options.canAskAgain ?? true,
      requestPermission: async () => {
        const next = await requestSpy();
        setStatus(next);
        return next;
      },
    };
  }

  function CameraPreview(props: CameraPreviewAdapterProps) {
    previewRenderCount += 1;
    lastPreviewProps = props;
    return React.createElement('MockCameraPreview', props);
  }

  return {
    adapter: {
      isAvailable: options.isAvailable ?? true,
      usePermission,
      CameraPreview,
    },
    requestSpy,
    getLastPreviewProps: () => lastPreviewProps,
    getPreviewRenderCount: () => previewRenderCount,
  };
}

describe('barcodeCamera i18n', () => {
  it('maintains 100% FR/EN key parity, prefix discipline, and exact integration in messages.ts', () => {
    const frKeys = Object.keys(barcodeCameraFr).sort();
    const enKeys = Object.keys(barcodeCameraEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThanOrEqual(20);

    for (const key of frKeys) {
      expect(key.startsWith('barcodeCamera.')).toBe(true);
      const frValue = barcodeCameraFr[key as keyof typeof barcodeCameraFr];
      const enValue = barcodeCameraEn[key as keyof typeof barcodeCameraEn];
      expect(frValue.trim().length).toBeGreaterThan(0);
      expect(enValue.trim().length).toBeGreaterThan(0);
      expect(baseFr[key as keyof typeof baseFr]).toBe(frValue);
      expect(baseEn[key as keyof typeof baseEn]).toBe(enValue);
    }

    expect(
      tBarcodeCamera('fr', 'barcodeCamera.scanLocked', {
        code: '3017620422003',
      }),
    ).toBe('Code-barres détecté : 3017620422003');
    expect(
      tBarcodeCamera('en', 'barcodeCamera.scanLocked', {
        code: '3017620422003',
      }),
    ).toBe('Barcode detected: 3017620422003');
  });
});

describe('BarcodeScannerModal UI & permissions', () => {
  it('renders undetermined permission state and transitions to live camera on approval', async () => {
    const harness = createMockCameraHarness({
      initialStatus: 'undetermined',
      requestResult: 'granted',
    });
    const onBarcodeScanned = vi.fn();
    const onClose = vi.fn();

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={onBarcodeScanned}
        onClose={onClose}
        cameraAdapter={harness.adapter}
      />,
    );

    expect(allText()).toContain('Accès à la caméra requis');
    expect(findButton('Autoriser la caméra')).toBeDefined();
    expect(harness.getPreviewRenderCount()).toBe(0);

    await tap('Autoriser la caméra');

    expect(harness.requestSpy).toHaveBeenCalledTimes(1);
    expect(harness.getPreviewRenderCount()).toBeGreaterThan(0);
    expect(harness.getLastPreviewProps()?.barcodeTypes).toEqual(
      SUPPORTED_BARCODE_TYPES,
    );
    expect(harness.getLastPreviewProps()?.barcodeTypes).toEqual([
      'ean13',
      'ean8',
      'upc_a',
      'upc_e',
    ]);
    expect(findButton('Allumer la lampe')).toBeDefined();
    expect(findButton('Fermer')).toBeDefined();

    await tap('Fermer');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('transitions from undetermined to denied when user declines permission', async () => {
    const harness = createMockCameraHarness({
      initialStatus: 'undetermined',
      requestResult: 'denied',
      canAskAgain: false,
    });

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={vi.fn()}
        onClose={vi.fn()}
        cameraAdapter={harness.adapter}
      />,
    );

    await tap('Autoriser la caméra');

    expect(allText()).toContain('Accès à la caméra refusé');
    expect(findButton('Saisir le code-barres manuellement')).toBeDefined();
    expect(harness.getPreviewRenderCount()).toBe(0);
  });

  it('renders denied state with honest notice and working manual GS1 barcode fallback', async () => {
    const harness = createMockCameraHarness({
      initialStatus: 'denied',
      canAskAgain: false,
    });
    const onBarcodeScanned = vi.fn();

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={onBarcodeScanned}
        onClose={vi.fn()}
        cameraAdapter={harness.adapter}
      />,
    );

    expect(allText()).toContain('Accès à la caméra refusé');
    expect(findButton('Saisir le code-barres manuellement')).toBeDefined();
    await tap('Saisir le code-barres manuellement');

    // Invalid barcode shows error feedback and does not submit
    await typeText('Code-barres (EAN / UPC)', '3017620422004');
    await tap('Valider le code-barres');
    expect(onBarcodeScanned).not.toHaveBeenCalled();
    expect(allText()).toContain('Code-barres invalide (« 3017620422004 »)');

    // Valid EAN-13 with formatting dashes normalizes cleanly
    await typeText('Code-barres (EAN / UPC)', ' 3017-6204-2200-3 ');
    await tap('Valider le code-barres');
    expect(onBarcodeScanned).toHaveBeenCalledTimes(1);
    expect(onBarcodeScanned).toHaveBeenCalledWith('3017620422003');
  });

  it('renders unavailable state honestly and preserves manual fallback', async () => {
    const onBarcodeScanned = vi.fn();

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={onBarcodeScanned}
        onClose={vi.fn()}
        cameraAdapter={UNAVAILABLE_CAMERA_ADAPTER}
      />,
    );

    expect(allText()).toContain('Caméra indisponible');
    await typeText('Code-barres (EAN / UPC)', '96385074'); // valid EAN-8
    await tap('Valider le code-barres');
    expect(onBarcodeScanned).toHaveBeenCalledWith('96385074');
  });

  it('validates live EAN-13 scan, rejects invalid codes with error feedback, and enforces anti-double-scan lock', async () => {
    const harness = createMockCameraHarness({
      initialStatus: 'granted',
    });
    const onBarcodeScanned = vi.fn();

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={onBarcodeScanned}
        onClose={vi.fn()}
        cameraAdapter={harness.adapter}
      />,
    );

    const previewProps = harness.getLastPreviewProps();
    expect(previewProps?.onBarcodeScanned).toBeTypeOf('function');

    // 1. Invalid checksum code -> shows error, does NOT lock, does NOT invoke callback
    await act(async () => {
      previewProps!.onBarcodeScanned!({
        data: '3017620422004',
        type: 'ean13',
      });
    });
    expect(onBarcodeScanned).not.toHaveBeenCalled();
    expect(allText()).toContain('Code-barres invalide (« 3017620422004 »)');
    expect(harness.getLastPreviewProps()?.onBarcodeScanned).toBeTypeOf(
      'function',
    );

    // 2. Rapid duplicate valid EAN-13 callbacks in the same tick -> triggers ONLY ONCE
    const activeCallback = harness.getLastPreviewProps()!.onBarcodeScanned!;
    await act(async () => {
      activeCallback({ data: '3017620422003', type: 'ean13' });
      activeCallback({ data: '3017620422003', type: 'ean13' });
      activeCallback({ data: '036000291452', type: 'upc_a' });
    });

    expect(onBarcodeScanned).toHaveBeenCalledTimes(1);
    expect(onBarcodeScanned).toHaveBeenCalledWith('3017620422003');
    expect(allText()).toContain('Code-barres détecté : 3017620422003');
    // CameraView barcode callback is paused while locked
    expect(harness.getLastPreviewProps()?.onBarcodeScanned).toBeUndefined();

    // 3. Reset lock via "Scanner un autre code" -> next valid UPC-A succeeds
    await tap('Scanner un autre code');
    const unlockedCallback = harness.getLastPreviewProps()?.onBarcodeScanned;
    expect(unlockedCallback).toBeTypeOf('function');

    await act(async () => {
      unlockedCallback!({ data: '036000291452', type: 'upc_a' });
    });
    expect(onBarcodeScanned).toHaveBeenCalledTimes(2);
    expect(onBarcodeScanned).toHaveBeenNthCalledWith(2, '036000291452');
  });

  it('toggles torch state on CameraPreview cleanly', async () => {
    const harness = createMockCameraHarness({
      initialStatus: 'granted',
    });

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={vi.fn()}
        onClose={vi.fn()}
        cameraAdapter={harness.adapter}
      />,
    );

    expect(harness.getLastPreviewProps()?.enableTorch).toBe(false);
    expect(findButton('Allumer la lampe')).toBeDefined();

    await tap('Allumer la lampe');
    expect(harness.getLastPreviewProps()?.enableTorch).toBe(true);
    expect(findButton('Éteindre la lampe')).toBeDefined();

    await tap('Éteindre la lampe');
    expect(harness.getLastPreviewProps()?.enableTorch).toBe(false);
    expect(findButton('Allumer la lampe')).toBeDefined();
  });

  it('falls back to unavailable notice when CameraPreview reports a mount error', async () => {
    const harness = createMockCameraHarness({
      initialStatus: 'granted',
    });

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={vi.fn()}
        onClose={vi.fn()}
        cameraAdapter={harness.adapter}
      />,
    );

    await act(async () => {
      harness.getLastPreviewProps()!.onMountError!({
        message: 'Camera hardware failed',
      });
    });

    expect(allText()).toContain('Caméra indisponible');
    expect(allText()).toContain('Impossible de démarrer l’aperçu caméra');
  });

  it('supports English locale and resets lock when modal closes and reopens', async () => {
    const harness = createMockCameraHarness({
      initialStatus: 'granted',
    });
    const onBarcodeScanned = vi.fn();

    await mount(
      <BarcodeScannerModal
        visible
        locale="en"
        onBarcodeScanned={onBarcodeScanned}
        onClose={vi.fn()}
        cameraAdapter={harness.adapter}
      />,
    );

    expect(allText()).toContain('Scan barcode');
    expect(findButton('Turn torch on')).toBeDefined();
    expect(findButton('Close')).toBeDefined();

    await act(async () => {
      harness.getLastPreviewProps()!.onBarcodeScanned!({
        data: '3017620422003',
        type: 'ean13',
      });
    });
    expect(harness.getLastPreviewProps()?.onBarcodeScanned).toBeUndefined();

    // Close modal -> returns null
    await act(async () => {
      root!.update(
        <BarcodeScannerModal
          visible={false}
          locale="en"
          onBarcodeScanned={onBarcodeScanned}
          onClose={vi.fn()}
          cameraAdapter={harness.adapter}
        />,
      );
    });
    expect(nodes('Modal')).toHaveLength(0);

    // Reopen modal -> anti-double-scan lock is cleared
    await act(async () => {
      root!.update(
        <BarcodeScannerModal
          visible
          locale="en"
          onBarcodeScanned={onBarcodeScanned}
          onClose={vi.fn()}
          cameraAdapter={harness.adapter}
        />,
      );
    });
    expect(harness.getLastPreviewProps()?.onBarcodeScanned).toBeTypeOf(
      'function',
    );
  });

  it('bridges expo-camera CameraView and useCameraPermissions via createExpoCameraAdapter', async () => {
    let capturedCameraProps: Record<string, unknown> | undefined;
    const MockExpoCameraView = ((props: Record<string, unknown>) => {
      capturedCameraProps = props;
      return React.createElement('ExpoCameraView', props);
    }) as unknown as typeof ExpoCameraViewType;

    const grantedResponse = {
      status: 'granted',
      granted: true,
      canAskAgain: true,
      expires: 'never',
    } as PermissionResponse;

    const mockUseCameraPermissions = (() => [
      grantedResponse,
      async () => grantedResponse,
      async () => grantedResponse,
    ]) as unknown as typeof ExpoUseCameraPermissionsType;

    const adapter = createExpoCameraAdapter({
      CameraView: MockExpoCameraView,
      useCameraPermissions: mockUseCameraPermissions,
    });
    const onBarcodeScanned = vi.fn();

    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={onBarcodeScanned}
        onClose={vi.fn()}
        cameraAdapter={adapter}
      />,
    );

    expect(capturedCameraProps).toBeDefined();
    expect(capturedCameraProps?.facing).toBe('back');
    expect(capturedCameraProps?.enableTorch).toBe(false);
    expect(capturedCameraProps?.barcodeScannerSettings).toEqual({
      barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e'],
    });

    const nativeOnScan = capturedCameraProps?.onBarcodeScanned as (res: {
      data: string;
      type: string;
    }) => void;
    await act(async () => {
      nativeOnScan({ data: '3017620422003', type: 'ean13' });
    });
    expect(onBarcodeScanned).toHaveBeenCalledWith('3017620422003');
  });

  it('wires FoodSearch camera scanner button to BarcodeScannerModal and triggers onBarcodeLookup', async () => {
    const harness = createMockCameraHarness({ initialStatus: 'granted' });
    const scannedFood: CanonicalFoodItem = {
      id: 'food-barcode-hit',
      provider: 'OPEN_FOOD_FACTS',
      barcode: '3017620422003',
      name: 'Pâte à tartiner',
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: { energy_kcal: { value: 539, unit: 'kcal' } },
      servings: [
        {
          id: 'srv-100g',
          label: '100 g',
          unit: 'g',
          amount: 100,
          gramWeight: 100,
          isDefault: true,
        },
      ],
      qualityScore: 85,
      qualityLabel: 'TRUSTED',
      createdAt: '2026-09-15T12:00:00.000Z',
      updatedAt: '2026-09-15T12:00:00.000Z',
    };
    const onBarcodeLookup = vi.fn().mockResolvedValue(scannedFood);
    const onSelectFood = vi.fn();

    await mount(
      <FoodSearch
        results={[]}
        locale="fr"
        onBarcodeLookup={onBarcodeLookup}
        onSelectFood={onSelectFood}
        cameraAdapter={harness.adapter}
      />,
    );

    await tap('Scanner un code-barres');
    const previewProps = harness.getLastPreviewProps();
    expect(previewProps?.onBarcodeScanned).toBeTypeOf('function');

    await act(async () => {
      previewProps!.onBarcodeScanned!({
        data: '3017620422003',
        type: 'ean13',
      });
    });

    expect(onBarcodeLookup).toHaveBeenCalledWith('3017620422003');
    expect(onSelectFood).toHaveBeenCalledWith(scannedFood);
  });

  it('does not flash UNAVAILABLE_CAMERA_ADAPTER while dynamically loading expo-camera', async () => {
    await mount(
      <BarcodeScannerModal
        visible
        locale="fr"
        onBarcodeScanned={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    // On initial synchronous render before dynamic expo-camera resolves, no "Caméra indisponible" flash
    expect(allText()).not.toContain('Caméra indisponible');
  });
});
