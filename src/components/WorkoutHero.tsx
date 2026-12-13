import type { PropsWithChildren } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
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
}: {
  eyebrow?: string;
  title: string;
  compact?: boolean;
} & PropsWithChildren) {
  const c = useTheme();
  const tint = c === palettes.dark ? '#142C60' : '#DCE7FF';
  return (
    <View
      style={[styles.card, { backgroundColor: compact ? tint : c.surface }]}
    >
      {compact ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Image
            source={discs}
            accessible={false}
            resizeMode="cover"
            style={styles.discs}
          />
          <SvgXml
            style={StyleSheet.absoluteFill}
            width="100%"
            height="100%"
            accessible={false}
            xml={`<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
            <defs><linearGradient id="tint" x2="100%" y2="0%">
              <stop offset="0.4" stop-color="${tint}"/>
              <stop offset="0.51" stop-color="${tint}" stop-opacity="0.85"/>
              <stop offset="0.68" stop-color="${tint}" stop-opacity="0"/>
            </linearGradient></defs>
            <rect width="100%" height="100%" fill="url(#tint)"/>
          </svg>`}
          />
        </View>
      ) : (
        <TrainingPhoto height={170} />
      )}
      <View style={[styles.copy, compact && styles.compact]}>
        {eyebrow && (
          <View style={styles.eyebrow}>
            <Icon name="dumbbell" size={16} color={c.accent} />
            <AppText
              style={{
                flexShrink: 1,
                color: c.accent,
                fontSize: 12,
                fontWeight: '700',
              }}
            >
              {eyebrow}
            </AppText>
          </View>
        )}
        <AppText
          accessibilityRole="header"
          numberOfLines={compact ? 3 : undefined}
          adjustsFontSizeToFit={compact}
          minimumFontScale={0.72}
          style={[
            styles.title,
            compact && styles.heroTitle,
            compact && title.length > 12 && styles.routineTitle,
            { color: c.text },
          ]}
        >
          {title}
        </AppText>
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  brand: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1 },
  mark: { width: 25, height: 25 },
  name: { fontWeight: '800', fontSize: 28, letterSpacing: -1.5, flexShrink: 1 },
  fullImage: { width: '100%', aspectRatio: 1.5 },
  card: { borderRadius: radius.lg, overflow: 'hidden' },
  discs: { width: '100%', height: '100%', position: 'absolute', left: '20%' },
  copy: { padding: 18, gap: 12 },
  compact: {
    minHeight: 232,
    width: '56%',
    paddingRight: 0,
    gap: 7,
    justifyContent: 'center',
  },
  eyebrow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: {
    fontWeight: '800',
    fontSize: 25,
    lineHeight: 31,
    letterSpacing: -0.85,
  },
  routineTitle: { fontSize: 27, lineHeight: 31, letterSpacing: -0.95 },
  heroTitle: { fontSize: 33, lineHeight: 37, letterSpacing: -1.4 },
});
