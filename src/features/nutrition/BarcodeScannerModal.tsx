import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type ComponentType,
} from 'react';
import { Modal, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  BarcodeScanningResult,
  CameraView as ExpoCameraViewType,
  PermissionResponse,
  useCameraPermissions as ExpoUseCameraPermissionsType,
} from 'expo-camera';
import { Button, Card, Label, Row } from '../../components/ui';
import {
  tBarcodeCamera,
  type BarcodeCameraKey,
} from '../../i18n/barcodeCamera';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { normalizeBarcode } from './providers/types';

export const SUPPORTED_BARCODE_TYPES = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
] as const;

export type SupportedBarcodeType = (typeof SUPPORTED_BARCODE_TYPES)[number];

export type CameraPermissionState =
  'undetermined' | 'granted' | 'denied' | 'unavailable';

export interface BarcodeScanPayload {
  data: string;
  type?: string;
}

export interface CameraPreviewAdapterProps {
  enableTorch: boolean;
  barcodeTypes: readonly SupportedBarcodeType[];
  onBarcodeScanned?: (result: BarcodeScanPayload) => void;
  onMountError?: (event: { message: string }) => void;
}

export interface BarcodeCameraPermissionHookResult {
  status: CameraPermissionState;
  canAskAgain?: boolean;
  requestPermission: () => Promise<CameraPermissionState>;
}

export interface BarcodeCameraAdapter {
  /** Whether the camera hardware/runtime is available. Defaults to true. */
  isAvailable?: boolean;
  /** React hook returning current camera permission state and a request helper. */
  usePermission: () => BarcodeCameraPermissionHookResult;
  /** Component rendering the live camera preview. */
  CameraPreview: ComponentType<CameraPreviewAdapterProps>;
}

export interface BarcodeScannerModalProps {
  /** Whether the modal is visible. Defaults to true. */
  visible?: boolean;
  /** Active UI locale. Defaults to 'fr'. */
  locale?: 'fr' | 'en';
  /** Invoked with a GS1-validated, digit-only barcode string (EAN-13, EAN-8, UPC-A, UPC-E). */
  onBarcodeScanned: (normalizedCode: string) => void | Promise<void>;
  /** Invoked when the user dismisses the scanner modal. */
  onClose: () => void;
  /** Optional injectable camera adapter for tests and non-native runtimes. */
  cameraAdapter?: BarcodeCameraAdapter;
}

interface ExpoCameraRuntimeModule {
  CameraView: typeof ExpoCameraViewType;
  useCameraPermissions: typeof ExpoUseCameraPermissionsType;
}

function mapExpoPermission(
  response: PermissionResponse | null,
): CameraPermissionState {
  if (!response) return 'undetermined';
  if (response.granted || response.status === 'granted') return 'granted';
  if (response.status === 'denied') return 'denied';
  return 'undetermined';
}

function useUnavailablePermission(): BarcodeCameraPermissionHookResult {
  const requestPermission = useCallback(
    async (): Promise<CameraPermissionState> => 'unavailable',
    [],
  );
  return {
    status: 'unavailable',
    canAskAgain: false,
    requestPermission,
  };
}

function NullCameraPreview() {
  return null;
}

export const UNAVAILABLE_CAMERA_ADAPTER: BarcodeCameraAdapter = {
  isAvailable: false,
  usePermission: useUnavailablePermission,
  CameraPreview: NullCameraPreview,
};

export function createExpoCameraAdapter(
  expoCamera: ExpoCameraRuntimeModule,
): BarcodeCameraAdapter {
  const ExpoCameraView = expoCamera.CameraView;
  const expoUseCameraPermissions = expoCamera.useCameraPermissions;

  function useExpoPermission(): BarcodeCameraPermissionHookResult {
    const [response, requestNativePermission] = expoUseCameraPermissions();
    const requestPermission = async (): Promise<CameraPermissionState> => {
      try {
        const next = await requestNativePermission();
        return mapExpoPermission(next);
      } catch {
        return 'unavailable';
      }
    };

    return {
      status: mapExpoPermission(response),
      canAskAgain: response?.canAskAgain ?? true,
      requestPermission,
    };
  }

  function ExpoCameraPreview({
    enableTorch,
    barcodeTypes,
    onBarcodeScanned,
    onMountError,
  }: CameraPreviewAdapterProps) {
    const handleScanned = useCallback(
      (result: BarcodeScanningResult) => {
        onBarcodeScanned?.({ data: result.data, type: result.type });
      },
      [onBarcodeScanned],
    );

    return (
      <ExpoCameraView
        style={styles.cameraView}
        facing="back"
        enableTorch={enableTorch}
        barcodeScannerSettings={{ barcodeTypes: [...barcodeTypes] }}
        onBarcodeScanned={onBarcodeScanned ? handleScanned : undefined}
        onMountError={onMountError}
      />
    );
  }

  return {
    isAvailable: true,
    usePermission: useExpoPermission,
    CameraPreview: ExpoCameraPreview,
  };
}

let cachedDefaultAdapter: BarcodeCameraAdapter | null = null;

async function resolveDefaultExpoCameraAdapter(): Promise<BarcodeCameraAdapter> {
  if (cachedDefaultAdapter) return cachedDefaultAdapter;
  try {
    const mod = await import('expo-camera');
    if (
      typeof mod.useCameraPermissions !== 'function' ||
      typeof mod.CameraView !== 'function'
    ) {
      cachedDefaultAdapter = UNAVAILABLE_CAMERA_ADAPTER;
      return cachedDefaultAdapter;
    }

    if (typeof mod.CameraView.isAvailableAsync === 'function') {
      try {
        const available = await mod.CameraView.isAvailableAsync();
        if (!available) {
          cachedDefaultAdapter = UNAVAILABLE_CAMERA_ADAPTER;
          return cachedDefaultAdapter;
        }
      } catch {
        // On iOS/Android, CameraView.isAvailableAsync throws UnavailabilityError;
        // native platforms proceed via permission check + onMountError fallback.
      }
    }

    cachedDefaultAdapter = createExpoCameraAdapter({
      CameraView: mod.CameraView,
      useCameraPermissions: mod.useCameraPermissions,
    });
    return cachedDefaultAdapter;
  } catch {
    cachedDefaultAdapter = UNAVAILABLE_CAMERA_ADAPTER;
    return cachedDefaultAdapter;
  }
}

interface BarcodeScannerContentProps {
  adapter: BarcodeCameraAdapter;
  visible: boolean;
  locale: 'fr' | 'en';
  onBarcodeScanned: (normalizedCode: string) => void | Promise<void>;
  onClose: () => void;
}

function BarcodeScannerContent({
  adapter,
  visible,
  locale,
  onBarcodeScanned,
  onClose,
}: BarcodeScannerContentProps) {
  const c = useTheme();
  const t = useCallback(
    (key: BarcodeCameraKey, params?: Record<string, string | number>) =>
      tBarcodeCamera(locale, key, params),
    [locale],
  );

  const permission = adapter.usePermission();

  const [torchEnabled, setTorchEnabled] = useState(false);
  const [scannedLock, setScannedLock] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [requestingPermission, setRequestingPermission] = useState(false);
  const [overrideState, setOverrideState] = useState<{
    baseStatus: CameraPermissionState;
    nextStatus: CameraPermissionState;
  } | null>(null);
  const [mountError, setMountError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);
  const [manualHighlighted, setManualHighlighted] = useState(false);

  const scannedLockRef = useRef(false);
  const isMountedRef = useRef(true);
  const manualInputRef = useRef<ComponentRef<typeof TextInput> | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const effectivePermissionStatus: CameraPermissionState = useMemo(() => {
    if (adapter.isAvailable === false || mountError !== null) {
      return 'unavailable';
    }
    if (permission.status === 'unavailable') {
      return 'unavailable';
    }
    if (permission.status === 'granted') {
      return 'granted';
    }
    const activeOverride =
      overrideState && overrideState.baseStatus === permission.status
        ? overrideState.nextStatus
        : null;
    return activeOverride ?? permission.status;
  }, [adapter.isAvailable, mountError, permission.status, overrideState]);

  const handleRequestPermission = useCallback(async () => {
    if (requestingPermission) return;
    const baseStatus = permission.status;
    setRequestingPermission(true);
    try {
      const nextStatus = await permission.requestPermission();
      if (!isMountedRef.current) return;
      setOverrideState({ baseStatus, nextStatus });
    } catch {
      if (!isMountedRef.current) return;
      setOverrideState({ baseStatus, nextStatus: 'unavailable' });
    } finally {
      if (isMountedRef.current) {
        setRequestingPermission(false);
      }
    }
  }, [permission, requestingPermission]);

  const handleLiveBarcodeScanned = useCallback(
    (payload: BarcodeScanPayload) => {
      if (scannedLockRef.current) return;
      const raw = typeof payload.data === 'string' ? payload.data : '';
      try {
        const normalized = normalizeBarcode(raw);
        scannedLockRef.current = true;
        setScannedLock(true);
        setLastScannedCode(normalized);
        setScanError(null);
        void onBarcodeScanned(normalized);
      } catch {
        setScanError(
          t('barcodeCamera.invalidCode', { code: raw.trim() || '—' }),
        );
      }
    },
    [onBarcodeScanned, t],
  );

  const handleResetScanLock = useCallback(() => {
    scannedLockRef.current = false;
    setScannedLock(false);
    setLastScannedCode(null);
    setScanError(null);
  }, []);

  const handleMountError = useCallback((event: { message: string }) => {
    setMountError(event.message || 'CAMERA_MOUNT_ERROR');
    setTorchEnabled(false);
  }, []);

  const handleFocusManualEntry = useCallback(() => {
    setManualHighlighted(true);
    manualInputRef.current?.focus();
  }, []);

  const handleManualSubmit = useCallback(() => {
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    try {
      const normalized = normalizeBarcode(trimmed);
      setManualError(null);
      setManualCode(normalized);
      void onBarcodeScanned(normalized);
    } catch {
      setManualError(t('barcodeCamera.invalidCode', { code: trimmed }));
    }
  }, [manualCode, onBarcodeScanned, t]);

  const CameraPreview = adapter.CameraPreview;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView
        edges={['top', 'left', 'right', 'bottom']}
        style={[styles.safeArea, { backgroundColor: c.background }]}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <Card>
            <Row>
              <View style={styles.flex}>
                <Label large>{t('barcodeCamera.title')}</Label>
              </View>
              <Button
                title={t('barcodeCamera.close')}
                secondary
                onPress={onClose}
              />
            </Row>

            <Label muted>{t('barcodeCamera.subtitle')}</Label>
            <Text style={[styles.formatsText, { color: c.muted }]}>
              {t('barcodeCamera.supportedFormats')}
            </Text>

            {effectivePermissionStatus === 'undetermined' && (
              <View
                style={[
                  styles.statusCard,
                  { backgroundColor: c.raised, borderColor: c.border },
                ]}
              >
                <Text style={[styles.statusTitle, { color: c.text }]}>
                  {t('barcodeCamera.permissionUndeterminedTitle')}
                </Text>
                <Text style={[styles.statusBody, { color: c.muted }]}>
                  {t('barcodeCamera.permissionUndeterminedBody')}
                </Text>
                <Button
                  title={
                    requestingPermission
                      ? t('barcodeCamera.permissionRequesting')
                      : t('barcodeCamera.permissionRequestCta')
                  }
                  disabled={requestingPermission}
                  onPress={() => {
                    void handleRequestPermission();
                  }}
                />
              </View>
            )}

            {effectivePermissionStatus === 'denied' && (
              <View
                accessibilityRole="alert"
                style={[
                  styles.statusCard,
                  { backgroundColor: c.raised, borderColor: c.border },
                ]}
              >
                <Text style={[styles.statusTitle, { color: c.text }]}>
                  {t('barcodeCamera.permissionDeniedTitle')}
                </Text>
                <Text style={[styles.statusBody, { color: c.muted }]}>
                  {t('barcodeCamera.permissionDeniedBody')}
                </Text>
                <Row>
                  <Button
                    title={t('barcodeCamera.manualToggleCta')}
                    onPress={handleFocusManualEntry}
                  />
                  {permission.canAskAgain === true && (
                    <Button
                      title={t('barcodeCamera.permissionRetryCta')}
                      secondary
                      disabled={requestingPermission}
                      onPress={() => {
                        void handleRequestPermission();
                      }}
                    />
                  )}
                </Row>
              </View>
            )}

            {effectivePermissionStatus === 'unavailable' && (
              <View
                accessibilityRole="alert"
                style={[
                  styles.statusCard,
                  { backgroundColor: c.raised, borderColor: c.border },
                ]}
              >
                <Text style={[styles.statusTitle, { color: c.text }]}>
                  {t('barcodeCamera.unavailableTitle')}
                </Text>
                <Text style={[styles.statusBody, { color: c.muted }]}>
                  {mountError
                    ? t('barcodeCamera.cameraError')
                    : t('barcodeCamera.unavailableBody')}
                </Text>
              </View>
            )}

            {effectivePermissionStatus === 'granted' && (
              <View style={styles.scannerSection}>
                <View
                  style={[
                    styles.cameraContainer,
                    { backgroundColor: c.raised, borderColor: c.border },
                  ]}
                >
                  <CameraPreview
                    enableTorch={torchEnabled}
                    barcodeTypes={SUPPORTED_BARCODE_TYPES}
                    onBarcodeScanned={
                      scannedLock ? undefined : handleLiveBarcodeScanned
                    }
                    onMountError={handleMountError}
                  />
                  <View
                    pointerEvents="none"
                    accessibilityLabel={t('barcodeCamera.frameGuide')}
                    style={styles.frameOverlay}
                  >
                    <View
                      style={[
                        styles.frameBox,
                        {
                          borderColor: scannedLock ? c.accent : c.text,
                        },
                      ]}
                    />
                  </View>
                </View>

                <Row>
                  <Button
                    title={
                      torchEnabled
                        ? t('barcodeCamera.torchOff')
                        : t('barcodeCamera.torchOn')
                    }
                    selected={torchEnabled}
                    secondary={!torchEnabled}
                    onPress={() => setTorchEnabled((prev) => !prev)}
                  />
                  {scannedLock && (
                    <Button
                      title={t('barcodeCamera.scanAgain')}
                      secondary
                      onPress={handleResetScanLock}
                    />
                  )}
                </Row>

                {scannedLock && lastScannedCode && (
                  <View
                    style={[
                      styles.statusCard,
                      { backgroundColor: c.raised, borderColor: c.accent },
                    ]}
                  >
                    <Text style={[styles.statusTitle, { color: c.text }]}>
                      {t('barcodeCamera.scanLocked', {
                        code: lastScannedCode,
                      })}
                    </Text>
                  </View>
                )}

                {scanError && (
                  <Text
                    accessibilityRole="alert"
                    style={[styles.errorText, { color: c.danger }]}
                  >
                    {scanError}
                  </Text>
                )}
              </View>
            )}
          </Card>

          <Card>
            <View
              style={[
                styles.manualSection,
                manualHighlighted && {
                  borderColor: c.accent,
                  borderWidth: 1,
                  borderRadius: radius.sm,
                  padding: spacing.sm,
                },
              ]}
            >
              <Label large>{t('barcodeCamera.manualTitle')}</Label>
              <View style={styles.inputGroup}>
                <Label muted>{t('barcodeCamera.manualLabel')}</Label>
                <TextInput
                  allowFontScaling
                  ref={manualInputRef}
                  accessibilityLabel={t('barcodeCamera.manualLabel')}
                  placeholder={t('barcodeCamera.manualPlaceholder')}
                  placeholderTextColor={c.muted}
                  keyboardType="number-pad"
                  value={manualCode}
                  onChangeText={(next) => {
                    setManualCode(next);
                    setManualError(null);
                  }}
                  onSubmitEditing={handleManualSubmit}
                  maxLength={32}
                  style={[
                    styles.input,
                    { fontFamily: 'IBMPlexMono-Medium' },
                    {
                      color: c.text,
                      backgroundColor: c.background,
                      borderColor: c.border,
                    },
                  ]}
                />
              </View>
              <Button
                title={t('barcodeCamera.manualSubmit')}
                disabled={!manualCode.trim()}
                onPress={handleManualSubmit}
              />
              {manualError && (
                <Text
                  accessibilityRole="alert"
                  style={[styles.errorText, { color: c.danger }]}
                >
                  {manualError}
                </Text>
              )}
            </View>
          </Card>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function DefaultExpoBarcodeScannerModal({
  visible,
  locale,
  onBarcodeScanned,
  onClose,
}: Omit<BarcodeScannerModalProps, 'cameraAdapter' | 'visible' | 'locale'> & {
  visible: boolean;
  locale: 'fr' | 'en';
}) {
  const c = useTheme();
  const [resolved, setResolved] = useState<{
    key: string;
    adapter: BarcodeCameraAdapter;
  } | null>(() =>
    cachedDefaultAdapter
      ? {
          key:
            cachedDefaultAdapter === UNAVAILABLE_CAMERA_ADAPTER
              ? 'unavailable'
              : 'expo',
          adapter: cachedDefaultAdapter,
        }
      : null,
  );

  const effectiveResolved =
    resolved ??
    (cachedDefaultAdapter
      ? {
          key:
            cachedDefaultAdapter === UNAVAILABLE_CAMERA_ADAPTER
              ? 'unavailable'
              : 'expo',
          adapter: cachedDefaultAdapter,
        }
      : null);
  const hasAdapter = effectiveResolved !== null;

  useEffect(() => {
    if (!visible || hasAdapter) return;
    let active = true;
    void resolveDefaultExpoCameraAdapter().then((adapter) => {
      if (!active) return;
      setResolved({
        key: adapter === UNAVAILABLE_CAMERA_ADAPTER ? 'unavailable' : 'expo',
        adapter,
      });
    });
    return () => {
      active = false;
    };
  }, [visible, hasAdapter]);

  if (!effectiveResolved) {
    return (
      <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
        <SafeAreaView
          edges={['top', 'left', 'right', 'bottom']}
          style={[styles.safeArea, { backgroundColor: c.background }]}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}
          >
            <Card>
              <Row>
                <View style={styles.flex}>
                  <Label large>
                    {tBarcodeCamera(locale, 'barcodeCamera.title')}
                  </Label>
                </View>
                <Button
                  title={tBarcodeCamera(locale, 'barcodeCamera.close')}
                  secondary
                  onPress={onClose}
                />
              </Row>
              <Label muted>
                {tBarcodeCamera(locale, 'barcodeCamera.permissionRequesting')}
              </Label>
            </Card>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    );
  }

  return (
    <BarcodeScannerContent
      key={effectiveResolved.key}
      adapter={effectiveResolved.adapter}
      visible={visible}
      locale={locale}
      onBarcodeScanned={onBarcodeScanned}
      onClose={onClose}
    />
  );
}

export function BarcodeScannerModal({
  visible = true,
  locale = 'fr',
  onBarcodeScanned,
  onClose,
  cameraAdapter,
}: BarcodeScannerModalProps) {
  if (!visible) return null;

  if (cameraAdapter) {
    return (
      <BarcodeScannerContent
        adapter={cameraAdapter}
        visible={visible}
        locale={locale}
        onBarcodeScanned={onBarcodeScanned}
        onClose={onClose}
      />
    );
  }

  return (
    <DefaultExpoBarcodeScannerModal
      visible={visible}
      locale={locale}
      onBarcodeScanned={onBarcodeScanned}
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  scrollContent: {
    padding: spacing.lg,
    gap: spacing.lg,
    paddingBottom: spacing.xxl,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
  },
  flex: {
    flex: 1,
  },
  formatsText: {
    fontSize: typography.caption,
  },
  statusCard: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  statusTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  statusBody: {
    fontSize: typography.caption,
  },
  scannerSection: {
    gap: spacing.md,
  },
  cameraContainer: {
    width: '100%',
    height: 280,
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
    position: 'relative',
  },
  cameraView: {
    width: '100%',
    height: '100%',
  },
  frameOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  frameBox: {
    width: '82%',
    height: 120,
    borderWidth: 2,
    borderRadius: radius.sm,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  manualSection: {
    gap: spacing.md,
  },
  inputGroup: {
    gap: spacing.xs,
  },
  input: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    minHeight: 48,
    fontSize: typography.body,
  },
});
