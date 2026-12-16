import type { PropsWithChildren, ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { DayArtwork } from './DayArtwork';
import type { IconName } from '../theme/icons';
import discs from '../../assets/images/orbite.jpg';
import accord from '../../assets/images/orbit-accord.png';
import { APP_NAME } from '../constants/brand';
import { palettes } from '../theme/colors';
import { radius } from '../theme/radius';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

export function BrandWordmark() {
  const c = useTheme();
  return (
    <View style={styles.brand} accessible accessibilityLabel={APP_NAME}>
      <Image accessible={false} source={accord} style={styles.mark} />
      <AppText
        numberOfLines={1}
        allowFontScaling={false}
        adjustsFontSizeToFit
        style={[styles.name, { color: c.text }]}
      >
        {APP_NAME}
      </AppText>
    </View>
  );
}

export function TrainingPhoto({ height }: { height?: number }) {
  return (
    <Image
      source={discs}
      accessible={false}
      resizeMode="cover"
      style={
        height === undefined ? styles.fullImage : { width: '100%', height }
      }
    />
  );
}

export function WorkoutHero({
  eyebrow,
  title,
  children,
  compact = false,
  icon = 'dumbbell',
  accessory,
  overlay,
}: {
  eyebrow?: string;
  title: string;
  compact?: boolean;
  icon?: IconName;
  accessory?: ReactNode;
  overlay?: ReactNode;
} & PropsWithChildren) {
  const c = useTheme();
  const tint = c === palettes.dark ? '#142C60' : '#DCE7FF';
  const singleWord = !/\s/.test(title.trim()) && title.length <= 13;
  return (
    <View
      style={[styles.card, { backgroundColor: compact ? tint : c.surface }]}
    >
      {compact ? <DayArtwork tint={tint} /> : <TrainingPhoto height={170} />}
      <View style={[styles.copy, compact && styles.compact]}>
        {(eyebrow || accessory) && (
          <View style={styles.heading}>
            {eyebrow && (
              <View style={styles.eyebrow}>
                <Icon name={icon} size={16} color={c.accent} />
                <AppText
                  numberOfLines={2}
                  style={[styles.caption, { color: c.accent }]}
                >
                  {eyebrow}
                </AppText>
              </View>
            )}
            {accessory}
          </View>
        )}
        <View style={compact ? styles.body : undefined}>
          <AppText
            accessibilityRole="header"
            numberOfLines={compact ? (singleWord ? 1 : 3) : undefined}
            adjustsFontSizeToFit={compact}
            minimumFontScale={singleWord ? 0.62 : 0.72}
            style={[
              styles.title,
              compact && styles.heroTitle,
              compact &&
                (title.length > 12 || (singleWord && title.length >= 10)) &&
                styles.routineTitle,
              { color: c.text },
            ]}
          >
            {title}
          </AppText>
          {children}
        </View>
      </View>
      {overlay}
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  mark: { width: 25, height: 25 },
  name: { fontWeight: '800', fontSize: 28, letterSpacing: -1.5, flexShrink: 1 },
  fullImage: { width: '100%', aspectRatio: 1.5 },
  card: { borderRadius: radius.lg, overflow: 'hidden' },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minHeight: 44,
    marginVertical: -5,
  },
  body: { width: '58%', gap: 7 },
  caption: { flexShrink: 1, fontSize: 12, fontWeight: '700' },
  copy: { padding: 18, gap: 12 },
  compact: {
    minHeight: 232,
    paddingTop: 16,
    paddingBottom: 18,
    gap: 7,
    justifyContent: 'center',
  },
  eyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  title: {
    fontWeight: '800',
    fontSize: 25,
    lineHeight: 31,
    letterSpacing: -0.85,
  },
  routineTitle: { fontSize: 27, lineHeight: 31, letterSpacing: -0.95 },
  heroTitle: { fontSize: 33, lineHeight: 37, letterSpacing: -1.4 },
});
