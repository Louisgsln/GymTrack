import { useCallback, useEffect, useState } from 'react';
import {
  Animated,
  AppState,
  Pressable,
  StyleSheet,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useVideoPlayer, VideoView } from 'expo-video';
import { StatusBar } from 'expo-status-bar';
import intro from '../../../assets/launch/cime.mp4';
import { useTranslation } from '../../i18n/useTranslation';
import { palettes } from '../../theme/colors';
import type { LaunchOverlayProps } from './LaunchOverlay';

const clipRatio = 9 / 20;
const clipDurationMs = 1000;

function launchFrame(width: number, height: number) {
  // Match the native surface to the clip for Android's first-frame callback.
  const videoWidth = Math.max(width, height * clipRatio);
  const videoHeight = videoWidth / clipRatio;
  return {
    position: 'absolute' as const,
    width: videoWidth,
    height: videoHeight,
    left: (width - videoWidth) / 2,
    top: (height - videoHeight) / 2,
  };
}

export function LaunchOverlay(props: LaunchOverlayProps) {
  const reducedMotion = useReducedMotion();
  const [dismissed, setDismissed] = useState(false);
  const dismiss = useCallback(() => setDismissed(true), []);
  if (reducedMotion || dismissed) return null;
  return <LaunchVideo {...props} dismiss={dismiss} />;
}

function LaunchVideo({
  ready,
  onLayout,
  dismiss,
}: LaunchOverlayProps & { dismiss(): void }) {
  const t = useTranslation();
  const windowSize = useWindowDimensions();
  const [size, setSize] = useState<{ width: number; height: number }>();
  const { width, height } = size ?? windowSize;
  const frame = launchFrame(width, height);
  const [started, setStarted] = useState(false);
  const opacity = useAnimatedValue(1);
  const player = useVideoPlayer(intro, (video) => {
    video.muted = true;
    video.audioMixingMode = 'mixWithOthers';
    video.loop = false;
  });
  const [finished, setFinished] = useState(() => player.status === 'error');

  useEffect(() => {
    const end = player.addListener('playToEnd', () => setFinished(true));
    const error = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') setFinished(true);
    });
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'background') setFinished(true);
    });
    return () => {
      end.remove();
      error.remove();
      state.remove();
    };
  }, [player]);

  // Give the decoder the entire bootstrap window. Only wait for a missing
  // first frame if the rest of the app could already be displayed.
  const waitingForApp = !ready && !started;
  useEffect(() => {
    if (finished || waitingForApp) return;
    // Normally playToEnd ends the intro. Allow a short grace period for stalls.
    const timeout = setTimeout(
      () => setFinished(true),
      started ? clipDurationMs + 400 : 1100,
    );
    return () => clearTimeout(timeout);
  }, [started, finished, waitingForApp]);

  useEffect(() => {
    if (!ready || !finished) return;
    const fade = Animated.timing(opacity, {
      toValue: 0,
      duration: 100,
      useNativeDriver: true,
    });
    fade.start(dismiss);
    return () => fade.stop();
  }, [dismiss, finished, opacity, ready]);

  return (
    <Animated.View
      style={[styles.layer, { opacity }]}
      onLayout={({ nativeEvent: { layout } }) => {
        if (layout.width <= 0 || layout.height <= 0) return;
        setSize({ width: layout.width, height: layout.height });
        onLayout();
      }}
      accessibilityViewIsModal
    >
      <StatusBar style="light" />
      <VideoView
        style={frame}
        player={player}
        surfaceType="textureView"
        contentFit="cover"
        nativeControls={false}
        allowsVideoFrameAnalysis={false}
        pointerEvents="none"
        onFirstFrameRender={() => {
          if (started || finished) return;
          setStarted(true);
          player.play();
        }}
      />
      {/* Match the blank first frame while the native decoder starts. */}
      {!started && <View style={styles.layer} pointerEvents="none" />}
      {ready && (
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityRole="button"
          accessibilityLabel={t('skip')}
          onPress={() => setFinished(true)}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    overflow: 'hidden',
    backgroundColor: palettes.dark.background,
  },
});
