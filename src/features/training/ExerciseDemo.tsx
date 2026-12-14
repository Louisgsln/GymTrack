import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { ExerciseClip } from '../../data/exerciseClips';

// Allocate a decoder on demand and release it on error or when leaving the sheet.
function DemoPlayer({
  clip,
  paused,
  onError,
}: {
  clip: ExerciseClip;
  paused: boolean;
  onError(): void;
}) {
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(clip.video, (video) => {
    video.muted = true;
    video.audioMixingMode = 'mixWithOthers';
    video.loop = true;
  });
  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    if (player.status === 'error') onError();
    return () => subscription.remove();
  }, [player, onError]);
  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [player, paused]);
  return (
    <>
      <VideoView
        style={styles.full}
        player={player}
        nativeControls={false}
        pointerEvents="none"
        surfaceType="textureView"
        contentFit="contain"
        onFirstFrameRender={() => setReady(true)}
      />
      {!ready && (
        <Image style={styles.full} resizeMode="contain" source={clip.poster} />
      )}
    </>
  );
}

export function ExerciseDemo({
  clip,
  name,
}: {
  clip: ExerciseClip;
  name: string;
}) {
  const theme = useTheme();
  const fr = usePreferences((s) => s.locale) === 'fr';
  const [mode, setMode] = useState<'poster' | 'playing' | 'paused' | 'failed'>(
    'poster',
  );
  const onError = useCallback(() => setMode('failed'), []);
  const playing = mode === 'playing';
  const retry = fr
    ? 'Lecture impossible. Réessayer'
    : 'Playback failed. Try again';
  const playLabel = playing
    ? fr
      ? 'Mettre en pause'
      : 'Pause'
    : fr
      ? 'Lire la démonstration 3D'
      : 'Play 3D demo';
  return (
    <Pressable
      testID="exercise-demo-play"
      accessibilityRole="button"
      accessibilityLabel={
        (mode === 'failed' ? retry : playLabel) + ' · ' + name
      }
      style={[
        styles.frame,
        { aspectRatio: clip.aspectRatio, backgroundColor: theme.raised },
      ]}
      onPress={() => setMode(playing ? 'paused' : 'playing')}
    >
      {mode === 'poster' || mode === 'failed' ? (
        <Image style={styles.full} resizeMode="contain" source={clip.poster} />
      ) : (
        <DemoPlayer clip={clip} paused={!playing} onError={onError} />
      )}
      {mode === 'failed' ? (
        <View style={styles.retry}>
          <AppText accessibilityLiveRegion="polite" style={styles.retryText}>
            {retry}
          </AppText>
        </View>
      ) : (
        <View
          style={[
            styles.play,
            { backgroundColor: playing ? 'rgba(8,19,45,0.78)' : theme.primary },
          ]}
        >
          <Icon
            name={playing ? 'pause' : 'play'}
            color={theme.onPrimary}
            size={19}
            filled
          />
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  retry: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(8,19,45,0.90)',
    borderRadius: 15,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  retryText: {
    color: '#fff',
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
  },
  frame: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
  },
  full: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    top: 0,
    left: 0,
  },
  play: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
