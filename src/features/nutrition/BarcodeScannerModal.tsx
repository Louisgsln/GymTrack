import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from 'react';
import {
  AppState,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { loadCameraRuntime } from './cameraRuntime';
import { AppText as Text } from '../../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import type {
  BarcodeScanningResult,
  CameraView as ExpoCameraViewType,
  PermissionResponse,
  useCameraPermissions as ExpoUseCameraPermissionsType,
} from 'expo-camera';
import { Button } from '../../components/ui';
import { Icon } from '../../components/Icon';
import { ScannerViewfinder } from './ScannerViewfinder';
import {
  tBarcodeCamera,
  type BarcodeCameraKey,
} from '../../i18n/barcodeCamera';
import { palettes } from '../../theme/colors';
import type { IconName } from '../../theme/icons';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { radius } from '../../theme/radius';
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
  onCameraReady?: () => void;
  onMountError?: (event: { message: string }) => void;
}

export interface BarcodeCameraPermissionHookResult {
  status: CameraPermissionState;
  checking?: boolean;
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
    const [response, requestNativePermission, readPermission] =
      expoUseCameraPermissions({ get: false });
    const [checking, setChecking] = useState(true);
    const [failed, setFailed] = useState(false);

    // Re-check the OS permission on each presentation, including a return
    // from Settings. The initial system prompt follows the user's scan tap.
    useEffect(() => {
      let active = true;
      const check = async () => {
        try {
          const current = await readPermission();
          if (
            active &&
            mapExpoPermission(current) === 'undetermined' &&
            current.canAskAgain
          ) {
            await requestNativePermission();
          }
        } catch {
          if (active) setFailed(true);
        } finally {
          if (active) setChecking(false);
        }
      };
      void check();
      return () => {
        active = false;
      };
    }, [readPermission, requestNativePermission]);

    const requestPermission = async (): Promise<CameraPermissionState> => {
      try {
        const next = await requestNativePermission();
        return mapExpoPermission(next);
      } catch {
        return 'unavailable';
      }
    };

    return {
      status: failed ? 'unavailable' : mapExpoPermission(response),
      checking,
      canAskAgain: response?.canAskAgain ?? true,
      requestPermission,
    };
  }

  function ExpoCameraPreview({
    enableTorch,
    barcodeTypes,
    onBarcodeScanned,
    onCameraReady,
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
        onCameraReady={onCameraReady}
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

function resolveCamera(): BarcodeCameraAdapter {
  try {
    const mod = loadCameraRuntime();
    if (mod.CameraView && typeof mod.useCameraPermissions === 'function') {
      return createExpoCameraAdapter(mod);
    }
  } catch {
    // Keep manual entry and a retry available for a transient native error.
  }
  return UNAVAILABLE_CAMERA_ADAPTER;
}

const CAMERA_START_TIMEOUT_MS = 8000;

type ScannerSessionProps = Omit<
  BarcodeScannerModalProps,
  'visible' | 'locale'
> & {
  locale: 'fr' | 'en';
};

function ScannerPresentation({
  cameraAdapter,
  locale,
  onBarcodeScanned,
  onClose,
}: ScannerSessionProps) {
  const [manual, setManual] = useState(false);
  const [shown, setShown] = useState(false);
  const [background, setBackground] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!shown) return;
    const subscription = AppState.addEventListener('change', (state) => {
      // System permission prompts briefly make iOS inactive. Only a real
      // background transition should release the preview and reset access.
      if (state === 'background') setBackground(true);
      if (state === 'active') setBackground(false);
    });
    return () => subscription.remove();
  }, [shown]);

  // Keep the native modal mounted. Replacing it mid-presentation can leave
  // iOS dismissing the first sheet as it tries to present the second.
  return (
    <Modal
      visible
      animationType="slide"
      onShow={() => setShown(true)}
      onRequestClose={manual ? () => setManual(false) : onClose}
    >
      {manual ? (
        <ManualEntry
          locale={locale}
          onBarcodeScanned={onBarcodeScanned}
          onClose={onClose}
          onBack={() => setManual(false)}
          manualCode={manualCode}
          setManualCode={setManualCode}
        />
      ) : shown && !background ? (
        <BarcodeScannerContent
          key={attempt}
          cameraAdapter={cameraAdapter}
          locale={locale}
          onBarcodeScanned={onBarcodeScanned}
          onClose={onClose}
          onRestart={() => setAttempt((previous) => previous + 1)}
          onManual={() => setManual(true)}
        />
      ) : (
        <View style={styles.live}>
          <StatusBar barStyle="light-content" />
          <ScannerViewfinder
            label={tBarcodeCamera(locale, 'barcodeCamera.frameGuide')}
            message={tBarcodeCamera(locale, 'barcodeCamera.starting')}
            error={false}
          />
          <SafeAreaView>
            <ScannerHeader locale={locale} onClose={onClose} live />
          </SafeAreaView>
        </View>
      )}
    </Modal>
  );
}

function BarcodeScannerContent({
  cameraAdapter,
  locale,
  onBarcodeScanned,
  onClose,
  onRestart,
  onManual,
}: ScannerSessionProps & {
  onRestart: () => void;
  onManual: () => void;
}) {
  const [adapter] = useState(() => cameraAdapter ?? resolveCamera());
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
  const [cameraReady, setCameraReady] = useState(false);
  const [settingsError, setSettingsError] = useState(false);

  const scannedLockRef = useRef(false);
  const isMountedRef = useRef(true);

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
      if (!isMountedRef.current || scannedLockRef.current) return;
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

  const shouldStart =
    effectivePermissionStatus === 'granted' && !permission.checking;
  useEffect(() => {
    if (!shouldStart || cameraReady || scannedLock) return;
    const timer = setTimeout(
      () => handleMountError({ message: 'CAMERA_START_TIMEOUT' }),
      CAMERA_START_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [cameraReady, handleMountError, scannedLock, shouldStart]);
  const handleReady = useCallback(() => setCameraReady(true), []);

  const showManual = () => {
    // Drop any already queued native detection while the preview is released.
    scannedLockRef.current = true;
    onManual();
  };
  const live = shouldStart || permission.checking;
  const manualColor = live ? palettes.dark.accentText : c.accent;
  const manualButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('barcodeCamera.manualToggleCta')}
      onPress={showManual}
      style={({ pressed }) => [
        styles.manualAction,
        live ? styles.liveManual : { backgroundColor: c.soft },
        pressed && styles.pressed,
      ]}
    >
      <Icon name="keyboard" size={21} color={manualColor} />
      <Text style={[styles.actionText, { color: manualColor }]}>
        {t('barcodeCamera.manualTitle')}
      </Text>
    </Pressable>
  );

  if (live) {
    const CameraPreview = adapter.CameraPreview;
    const message = lastScannedCode
      ? t('barcodeCamera.scanLocked', { code: lastScannedCode })
      : (scanError ??
        t(cameraReady ? 'barcodeCamera.subtitle' : 'barcodeCamera.starting'));
    return (
      <View style={styles.live}>
        <StatusBar barStyle="light-content" />
        {shouldStart && (
          <View style={StyleSheet.absoluteFill}>
            <CameraPreview
              enableTorch={torchEnabled}
              barcodeTypes={SUPPORTED_BARCODE_TYPES}
              onBarcodeScanned={
                scannedLock ? undefined : handleLiveBarcodeScanned
              }
              onCameraReady={handleReady}
              onMountError={handleMountError}
            />
          </View>
        )}
        <ScannerViewfinder
          label={t('barcodeCamera.frameGuide')}
          message={message}
          error={!!scanError}
        />
        <SafeAreaView style={styles.controls}>
          <ScannerHeader locale={locale} onClose={onClose} live />
          <View style={styles.dock}>
            <RoundAction
              icon="zap"
              label={t(
                torchEnabled
                  ? 'barcodeCamera.torchOff'
                  : 'barcodeCamera.torchOn',
              )}
              selected={torchEnabled}
              onPress={() => setTorchEnabled((prev) => !prev)}
              live
              large
            />
            {manualButton}
            <RoundAction
              icon="refresh-cw"
              label={t(
                scannedLock
                  ? 'barcodeCamera.scanAgain'
                  : 'barcodeCamera.restart',
              )}
              onPress={scannedLock ? handleResetScanLock : onRestart}
              live
              large
            />
          </View>
        </SafeAreaView>
      </View>
    );
  }

  const denied = effectivePermissionStatus === 'denied';
  const unavailable = effectivePermissionStatus === 'unavailable';
  const title = denied
    ? 'barcodeCamera.permissionDeniedTitle'
    : unavailable
      ? 'barcodeCamera.unavailableTitle'
      : 'barcodeCamera.permissionUndeterminedTitle';
  const body = denied
    ? 'barcodeCamera.permissionDeniedBody'
    : unavailable
      ? mountError
        ? 'barcodeCamera.cameraError'
        : 'barcodeCamera.unavailableBody'
      : 'barcodeCamera.permissionUndeterminedBody';
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
      <ScannerHeader locale={locale} onClose={onClose} />
      <ScrollView contentContainerStyle={styles.centered}>
        <View style={[styles.symbol, { backgroundColor: c.soft }]}>
          <Icon name="scan-barcode" size={36} color={c.accent} />
        </View>
        <Text
          accessibilityRole={denied || unavailable ? 'alert' : 'header'}
          style={[styles.statusTitle, { color: c.text }]}
        >
          {t(title)}
        </Text>
        <Text style={[styles.body, { color: c.muted }]}>{t(body)}</Text>
        <View style={styles.options}>
          {denied && (
            <Button
              title={t('barcodeCamera.settings')}
              onPress={() => {
                void Linking.openSettings().catch(() => setSettingsError(true));
              }}
            />
          )}
          {settingsError && (
            <Text
              accessibilityRole="alert"
              style={[styles.body, { color: c.danger }]}
            >
              {t('barcodeCamera.settingsError')}
            </Text>
          )}
          {unavailable ? (
            <Button title={t('barcodeCamera.restart')} onPress={onRestart} />
          ) : (
            (!denied || permission.canAskAgain === true) && (
              <Button
                title={t(
                  requestingPermission
                    ? 'barcodeCamera.permissionRequesting'
                    : denied
                      ? 'barcodeCamera.permissionRetryCta'
                      : 'barcodeCamera.permissionRequestCta',
                )}
                secondary={denied}
                disabled={requestingPermission}
                onPress={handleRequestPermission}
              />
            )
          )}
        </View>
        {manualButton}
      </ScrollView>
    </SafeAreaView>
  );
}

function RoundAction({
  icon,
  label,
  onPress,
  live,
  large,
  selected,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  live?: boolean;
  large?: boolean;
  selected?: boolean;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        large && styles.large,
        live ? styles.glass : { backgroundColor: c.soft },
        selected && styles.lit,
        pressed && styles.pressed,
      ]}
    >
      <Icon
        name={icon}
        size={large ? 23 : 21}
        color={selected ? palettes.dark.accentText : live ? '#FFFFFF' : c.text}
      />
    </Pressable>
  );
}

function ScannerHeader({
  locale,
  onClose,
  live,
  onBack,
}: Pick<ScannerSessionProps, 'locale' | 'onClose'> & {
  live?: boolean;
  onBack?: () => void;
}) {
  const c = useTheme();
  return (
    <View style={styles.header}>
      {onBack && (
        <RoundAction
          icon="arrow-left"
          label={tBarcodeCamera(locale, 'barcodeCamera.back')}
          onPress={onBack}
        />
      )}
      <Text
        accessibilityRole="header"
        style={[
          styles.title,
          { color: live ? '#FFFFFF' : c.text },
          onBack && styles.manualTitle,
        ]}
      >
        {tBarcodeCamera(
          locale,
          onBack ? 'barcodeCamera.manualTitle' : 'barcodeCamera.title',
        )}
      </Text>
      <RoundAction
        icon="x"
        live={live}
        label={tBarcodeCamera(locale, 'barcodeCamera.close')}
        onPress={onClose}
      />
    </View>
  );
}

function ManualEntry({
  locale,
  onClose,
  onBack,
  manualCode,
  setManualCode,
  onBarcodeScanned,
}: Omit<ScannerSessionProps, 'cameraAdapter'> & {
  onBack: () => void;
  manualCode: string;
  setManualCode: (text: string) => void;
}) {
  const c = useTheme();
  const [manualError, setManualError] = useState<string | null>(null);
  const t = (key: BarcodeCameraKey) => tBarcodeCamera(locale, key);

  function handleManualSubmit() {
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    try {
      const normalized = normalizeBarcode(trimmed);
      setManualError(null);
      setManualCode(normalized);
      void onBarcodeScanned(normalized);
    } catch {
      setManualError(
        tBarcodeCamera(locale, 'barcodeCamera.invalidCode', { code: trimmed }),
      );
    }
  }

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: c.background }]}>
      <ScannerHeader locale={locale} onClose={onClose} onBack={onBack} />
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.form}
      >
        <Text style={[styles.hint, { color: c.muted }]}>
          {t('barcodeCamera.manualHint')}
        </Text>
        <View
          style={[
            styles.field,
            {
              backgroundColor: c.surface,
              borderColor: manualError ? c.danger : c.accent,
            },
          ]}
        >
          <Icon
            name="scan-barcode"
            size={25}
            color={manualError ? c.danger : c.accent}
          />
          <TextInput
            autoFocus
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
            style={[styles.input, { color: c.text }]}
          />
        </View>
        {manualError && (
          <Text
            accessibilityRole="alert"
            style={[styles.hint, { color: c.danger }]}
          >
            {manualError}
          </Text>
        )}
        <Button
          title={t('barcodeCamera.manualSubmit')}
          disabled={!manualCode.trim()}
          onPress={handleManualSubmit}
        />
      </ScrollView>
    </SafeAreaView>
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

  return (
    <ScannerPresentation
      cameraAdapter={cameraAdapter}
      locale={locale}
      onBarcodeScanned={onBarcodeScanned}
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  live: { flex: 1, backgroundColor: palettes.dark.background },
  cameraView: { flex: 1 },
  controls: { flex: 1, justifyContent: 'space-between' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  title: { flex: 1, fontSize: 26, fontWeight: '800', letterSpacing: -0.8 },
  manualTitle: { fontSize: 20, textAlign: 'center', letterSpacing: -0.5 },
  dock: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingBottom: 22,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  large: { width: 52, height: 52, borderRadius: radius.md },
  glass: {
    backgroundColor: 'rgba(13, 41, 60, 0.78)',
    borderColor: 'rgba(232, 251, 255, 0.22)',
    borderWidth: 1,
  },
  lit: { backgroundColor: palettes.dark.accent },
  pressed: { opacity: 0.72 },
  manualAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 52,
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderRadius: radius.md,
  },
  liveManual: { flex: 1, backgroundColor: palettes.light.soft },
  actionText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  centered: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'stretch',
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 60,
    gap: 12,
  },
  symbol: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    width: 76,
    height: 76,
    borderRadius: radius.lg,
    marginBottom: 8,
  },
  statusTitle: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  body: { textAlign: 'center', fontSize: 15, lineHeight: 22 },
  options: { gap: 12, marginTop: 16 },
  form: {
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 30,
    gap: 16,
  },
  hint: { fontSize: 15, fontWeight: '500' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.md,
    borderWidth: 1.5,
    gap: 12,
  },
  input: {
    flex: 1,
    minHeight: 64,
    fontFamily: fontFace('600'),
    fontSize: 19,
    letterSpacing: 0.6,
    fontVariant: ['tabular-nums'],
  },
});
