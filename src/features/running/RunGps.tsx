import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  View,
  type AlertButton,
} from 'react-native';
import { useKeepAwake } from 'expo-keep-awake';
import { AppText } from '../../components/AppText';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { Locale } from './runPlan';
import { allowLockedRun, canRunLocked, type GpsMode } from './runLocation';

export function KeepRunAwake() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  return null;
}

type Props = {
  locale: Locale;
  mode: GpsMode | 'off';
  good: boolean;
  onEnable: (enable: boolean) => void;
};

export function RunGps({ locale, mode, good, onEnable }: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const [requesting, setRequesting] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  const watching = mode === 'foreground' || mode === 'background';
  const active = watching && good;
  const title = active
    ? fr
      ? 'GPS actif'
      : 'GPS on'
    : watching || mode === 'starting'
      ? fr
        ? 'Recherche GPS'
        : 'Finding GPS'
      : fr
        ? 'Sans GPS'
        : 'No GPS';
  const label =
    mode === 'disabled'
      ? fr
        ? 'Activez la localisation du téléphone puis réessayez.'
        : 'Turn on location services, then retry.'
      : mode === 'denied' || mode === 'blocked'
        ? fr
          ? 'Autorisez la position précise pour mesurer la distance et l’allure.'
          : 'Allow precise location for distance and pace.'
        : mode === 'unavailable'
          ? fr
            ? 'Le GPS est indisponible. Le chrono continue.'
            : 'GPS unavailable. The timer is still running.'
          : mode === 'off'
            ? fr
              ? 'Le chrono fonctionne sans enregistrer le parcours.'
              : 'The timer is running without location tracking.'
            : mode === 'background'
              ? fr
                ? 'Le GPS reste actif écran verrouillé.'
                : 'GPS stays on when the screen is locked.'
              : fr
                ? 'Gardez l’application ouverte pour suivre votre parcours.'
                : 'Keep the app open to track your route.';
  const settings = () => {
    void Linking.openSettings().catch(() => {});
  };
  const lock = async () => {
    setRequesting(true);
    const granted = await allowLockedRun();
    if (!mountedRef.current) return;
    setRequesting(false);
    if (granted) onEnable(true);
    else
      Alert.alert(
        fr ? 'Suivi écran verrouillé' : 'Lock screen tracking',
        fr
          ? 'Pour continuer écran verrouillé, autorisez toujours la localisation dans les réglages.'
          : 'To keep tracking with your screen locked, allow location access at all times in Settings.',
        [
          { text: fr ? 'Annuler' : 'Cancel', style: 'cancel' },
          { text: fr ? 'Réglages' : 'Settings', onPress: settings },
        ],
      );
  };
  function open() {
    const buttons: AlertButton[] = [
      { text: fr ? 'Fermer' : 'Close', style: 'cancel' },
    ];
    if (watching && canRunLocked && mode === 'foreground') {
      buttons.push({
        text: fr ? 'Autoriser écran verrouillé' : 'Allow while locked',
        onPress: () => void lock(),
      });
    } else if (mode === 'blocked' || mode === 'disabled') {
      buttons.push({ text: fr ? 'Réglages' : 'Settings', onPress: settings });
    }
    if (watching || mode === 'starting') {
      buttons.push({
        text: fr ? 'Couper le GPS' : 'Turn GPS off',
        onPress: () => onEnable(false),
      });
    } else {
      buttons.push({
        text: fr ? 'Activer le GPS' : 'Enable GPS',
        onPress: () => onEnable(true),
      });
    }
    const detail =
      watching && !active
        ? fr
          ? 'Placez-vous à l’extérieur avec une vue dégagée du ciel. '
          : 'Move outdoors with a clear view of the sky. '
        : '';
    const privacy = watching
      ? fr
        ? ' Le tracé reste sur ce téléphone. La pause arrête le GPS.'
        : ' The route stays on this phone. Pausing stops GPS.'
      : '';
    Alert.alert(title, detail + label + privacy, buttons);
  }
  const color = active
    ? c.success
    : watching || mode === 'starting'
      ? c.warning
      : c.muted;
  return (
    <Pressable
      testID="run-gps"
      accessibilityRole="button"
      disabled={requesting}
      accessibilityLabel={title}
      accessibilityHint={label}
      onPress={open}
      style={s.hit}
    >
      <View style={[s.badge, { backgroundColor: c.surface }]}>
        <View style={[s.dot, { backgroundColor: color }]} />
        <AppText style={[s.text, { color }]}>{title}</AppText>
      </View>
    </Pressable>
  );
}
const s = StyleSheet.create({
  hit: { minHeight: 44, justifyContent: 'center' },
  badge: {
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  text: { fontSize: 12, fontWeight: '700' },
});
