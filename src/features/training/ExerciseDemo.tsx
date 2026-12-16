import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { usePreferences } from '../../store/preferences';
import { palettes } from '../../theme/colors';
import type { ExerciseClip } from '../../data/exerciseClips';

// Both appearances use the same night studio as the baked animation.
const studio = palettes.dark;

// Allocate a decoder on demand and release it on error or when leaving the sheet.
function DemoPlayer({
  clip,
  paused,
  onReady,
  onError,
}: {
  clip: ExerciseClip;
  paused: boolean;
  onReady(): void;
  onError(): void;
}) {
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
    <VideoView
      style={styles.full}
      player={player}
      nativeControls={false}
      pointerEvents="none"
      surfaceType="textureView"
      contentFit="contain"
      onFirstFrameRender={onReady}
    />
  );
}

export function ExerciseDemo({
  clip,
  name,
  caption,
}: {
  clip: ExerciseClip;
  name: string;
  caption: string;
}) {
  const fr = usePreferences((s) => s.locale) === 'fr';
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<'poster' | 'playing' | 'paused' | 'failed'>(
    'poster',
  );
  const onReady = useCallback(() => setReady(true), []);
  const onError = useCallback(() => {
    setReady(false);
    setMode('failed');
  }, []);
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
      accessibilityHint={caption}
      style={styles.frame}
      onPress={() => setMode(playing ? 'paused' : 'playing')}
    >
      <View style={[styles.stage, { aspectRatio: clip.aspectRatio }]}>
        {(playing || mode === 'paused') && (
          <DemoPlayer
            clip={clip}
            paused={!playing}
            onReady={onReady}
            onError={onError}
          />
        )}
        {(!ready || mode === 'failed') && (
          <Image
            accessible={false}
            style={styles.full}
            resizeMode="contain"
            source={clip.poster}
            fadeDuration={0}
          />
        )}
      </View>
      <View style={styles.controls}>
        <View style={styles.swatch} />
        <View style={styles.labels}>
          <AppText style={styles.caption}>{caption}</AppText>
          {mode === 'failed' && (
            <AppText accessibilityLiveRegion="polite" style={styles.retry}>
              {retry}
            </AppText>
          )}
        </View>
        <View style={[styles.play, playing && styles.playing]}>
          <Icon
            name={mode === 'failed' ? 'refresh-cw' : playing ? 'pause' : 'play'}
            color={playing ? studio.accent : studio.onPrimary}
            size={16}
            filled={mode !== 'failed'}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 48,
    paddingVertical: 7,
    paddingLeft: 15,
    paddingRight: 10,
  },
  swatch: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: studio.accent,
  },
  labels: { flex: 1, gap: 2 },
  retry: { color: studio.accent, fontSize: 13 },
  caption: {
    color: studio.text,
    fontSize: 14,
    fontWeight: '600',
  },
  frame: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: studio.raised,
  },
  stage: { width: '100%', backgroundColor: studio.background },
  full: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    top: 0,
    left: 0,
  },
  play: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: studio.primary,
  },
  playing: { backgroundColor: studio.background },
});
