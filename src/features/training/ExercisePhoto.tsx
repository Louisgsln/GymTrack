import { memo, useCallback, useMemo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Icon } from '../../components/Icon';
import { AppText } from '../../components/AppText';
import { exerciseDemo } from './exerciseSearch';
import { palettes } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';
import type { Exercise } from '../../types/entities';
import anatomy from '../statistics/anatomy.json';
import { muscles, taxonomyValue } from './taxonomy';

export const MuscleFigure = memo(function MuscleFigure({
  figure,
  active,
  size,
}: {
  figure: (typeof anatomy)['front' | 'back'];
  active: string[];
  size: number;
}) {
  const c = useTheme();
  const activeKey = active.join(',');
  const xml = useMemo(() => {
    const activeSet = new Set(activeKey ? activeKey.split(',') : []);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 118 236">
   <path d="${figure.outline}" fill="${c.muted}" fill-opacity=".18" stroke="${c.muted}" stroke-opacity=".35" stroke-width="1.5"/>
   ${figure.muscles
     .map((m) =>
       m.paths
         .map((path) => {
           const transform =
             'transform' in path ? ` transform="${path.transform}"` : '';
           const highlighted = activeSet.has(m.id);
           return `<path fill="${highlighted ? c.accent : c.muted}" fill-opacity="${highlighted ? 1 : 0.18}" d="${path.d}"${transform}/>`;
         })
         .join(''),
     )
     .join('')}
 </svg>`;
  }, [activeKey, c.accent, c.muted, figure]);
  return (
    <SvgXml
      xml={xml}
      width={size * 0.5}
      height={size * 0.94}
      accessible={false}
    />
  );
});

const ExerciseFallback = memo(function ExerciseFallback({
  exercise,
  size,
}: {
  exercise: Exercise;
  size: number;
}) {
  const c = useTheme();
  const id = taxonomyValue(muscles, exercise.primaryMuscle);
  const active = useMemo(() => [id], [id]);
  const figure = [anatomy.front, anatomy.back].find((f) =>
    f.muscles.some((m) => m.id === id),
  );
  if (!figure || exercise.source !== 'GYMTRACK')
    return <Icon name="dumbbell" size={size * 0.41} color={c.accent} />;
  return <MuscleFigure figure={figure} active={active} size={size} />;
});

export const ExercisePhoto = memo(function ExercisePhoto({
  exercise,
  size = 58,
  uri,
  onError,
  label,
  showBadge = true,
}: {
  exercise: Exercise;
  size?: number;
  uri?: string;
  onError?: () => void;
  label?: string;
  showBadge?: boolean;
}) {
  const c = useTheme();
  const demo = exerciseDemo(exercise);
  const [failed, setFailed] = useState<number>();
  const source = demo
    ? demo.thumbnail !== failed
      ? demo.thumbnail
      : undefined
    : uri
      ? { uri }
      : undefined;
  const handleError = useCallback(() => {
    if (demo) setFailed(demo.thumbnail);
    else onError?.();
  }, [demo, onError]);
  return (
    <View
      style={[
        s.thumb,
        {
          width: size * 1.14,
          height: size,
          backgroundColor:
            demo && source !== undefined ? palettes.dark.soft : c.soft,
        },
      ]}
    >
      {source !== undefined ? (
        <Image
          accessibilityLabel={label}
          accessible={!!label}
          source={source}
          fadeDuration={demo ? 0 : undefined}
          resizeMode="cover"
          style={s.fill}
          onError={handleError}
        />
      ) : (
        <ExerciseFallback exercise={exercise} size={size} />
      )}
      {showBadge && demo && source !== undefined && (
        <View style={s.badge} pointerEvents="none">
          <AppText maxFontSizeMultiplier={1.2} style={s.badgeText}>
            3D
          </AppText>
        </View>
      )}
    </View>
  );
});
const s = StyleSheet.create({
  thumb: {
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fill: { width: '100%', height: '100%' },
  badge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    borderTopLeftRadius: 8,
    paddingLeft: 4,
    paddingRight: 6,
    paddingVertical: 1,
    backgroundColor: palettes.dark.background + 'E6',
  },
  badgeText: { fontSize: 10, fontWeight: '700', color: palettes.dark.accent },
});
