import type { PropsWithChildren, ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { DayArtwork } from './DayArtwork';
import type { IconName } from '../theme/icons';
import strength from '../../assets/images/cime-strength.webp';
import strengthLight from '../../assets/images/cime-strength-light.webp';
import darkLogo from '../../assets/images/cime-horizontal.png';
import lightLogo from '../../assets/images/cime-horizontal-light.png';
import { APP_NAME } from '../constants/brand';
import { palettes } from '../theme/colors';
import { heroShadow } from '../theme/shadows';
import { panel } from '../theme/surfaces';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

export function BrandWordmark() {
  const c = useTheme();
  return (
    <Image
      accessible
      accessibilityLabel={APP_NAME}
      resizeMode="contain"
      source={c === palettes.dark ? darkLogo : lightLogo}
      style={styles.brand}
    />
  );
}

export function TrainingPhoto({ height }: { height?: number }) {
  const c = useTheme();
  return (
    <Image
      source={c === palettes.dark ? strength : strengthLight}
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
  const singleWord = !/\s/.test(title.trim()) && title.length <= 13;
  return (
    <View style={[panel(c), heroShadow(c), styles.card]}>
      {compact ? (
        <DayArtwork tint={c.surface} />
      ) : (
        <TrainingPhoto height={178} />
      )}
      <View style={[styles.copy, compact && styles.compact]}>
        {(eyebrow || accessory) && (
          <View style={styles.heading}>
            {eyebrow && (
              <View style={styles.eyebrow}>
                <Icon name={icon} size={18} color={c.accent} />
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
  brand: {
    width: 140,
    maxWidth: '100%',
    height: 28,
    flexShrink: 1,
  },
  fullImage: { width: '100%', aspectRatio: 1.5 },
  card: { overflow: 'hidden' },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minHeight: 44,
    marginVertical: -5,
  },
  body: { width: '58%', gap: 7 },
  caption: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
  copy: { padding: 18, gap: 12 },
  compact: {
    minHeight: 222,
    paddingTop: 14,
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
