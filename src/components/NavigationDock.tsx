import { memo } from 'react';
import { PlatformPressable } from 'expo-router/react-navigation';
import type { BottomTabBarButtonProps } from 'expo-router/js-tabs';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useDerivedValue,
  withTiming,
} from 'react-native-reanimated';
import { SvgXml } from 'react-native-svg';
import { palettes } from '../theme/colors';
import type { IconName } from '../theme/icons';
import { radius } from '../theme/radius';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';
import { Icon } from './Icon';

export const tabTransitionMs = 230;
const top = 8;
const inset = 6;
const buttonHeight = 48;
const capsuleHeight = buttonHeight + 2 * inset;
const iconSize = 24;
const labelGap = 7;
const ink = palettes.dark.background;

// Only the capsule paints a background. The space around it stays transparent.
export function dockLayout(
  width: number,
  bottom: number,
  count: number,
  compact: boolean,
  sideInset = 0,
) {
  const available = width - 2 * sideInset;
  const capsule = Math.min(520, available - (available < 360 ? 24 : 32));
  const usable = capsule - 2 * inset;
  // Keep the four other targets at least 44 points wide as a label opens.
  const extra = Math.max(0, Math.min(usable - 44 * count, compact ? 62 : 82));
  const item = (usable - extra) / count;
  const safeBottom = Math.max(bottom + (Platform.OS === 'android' ? 8 : 0), 10);
  return {
    item,
    extra,
    bar: {
      width: capsule,
      start: (width - capsule) / 2,
      end: (width - capsule) / 2,
      height: top + capsuleHeight + safeBottom,
      paddingHorizontal: inset,
      paddingTop: top + inset,
      paddingBottom: safeBottom + inset,
    },
  };
}

export function DockBackground() {
  const c = useTheme();
  const dark = c === palettes.dark;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.capsule,
        {
          backgroundColor: c.navigation,
          borderColor: dark
            ? 'rgba(112, 232, 255, 0.20)'
            : 'rgba(0, 104, 158, 0.14)',
          boxShadow: dark
            ? '0 10px 30px rgba(0, 8, 18, 0.50), 0 1px 0 rgba(189, 249, 255, 0.12) inset'
            : '0 10px 28px rgba(6, 70, 99, 0.16), 0 1px 0 rgba(255, 255, 255, 0.9) inset',
        },
      ]}
    />
  );
}

const glacier = `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
  <defs>
    <linearGradient id="ice" x1="0%" y1="0%" x2="95%" y2="100%">
      <stop stop-color="#BDF9FF"/>
      <stop offset=".48" stop-color="#70E8FF"/>
      <stop offset="1" stop-color="#48CBF7"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#ice)"/>
</svg>`;

export const DockButton = memo(function DockButton({
  button,
  icon,
  label,
  layout: { item, extra },
}: {
  button: BottomTabBarButtonProps;
  icon: IconName;
  label: string;
  layout: ReturnType<typeof dockLayout>;
}) {
  const c = useTheme();
  const selected = button['aria-selected'] === true;
  const labelSpace = Math.max(0, item + extra - iconSize - 16);
  const focus = useDerivedValue(
    () =>
      withTiming(selected ? 1 : 0, {
        duration: tabTransitionMs,
        easing: Easing.out(Easing.cubic),
      }),
    [selected],
  );
  const slot = useAnimatedStyle(() => ({ width: item + extra * focus.get() }));
  const highlight = useAnimatedStyle(() => ({ opacity: focus.get() }));
  const caption = useAnimatedStyle(() => ({
    maxWidth: labelSpace * focus.get(),
    opacity: Math.max(0, 3 * focus.get() - 2),
  }));
  return (
    <Animated.View style={slot}>
      <PlatformPressable
        {...button}
        style={styles.button}
        android_ripple={{ borderless: true, radius: 22, color: c.highlight }}
        pressOpacity={0.75}
      >
        <Animated.View
          style={[StyleSheet.absoluteFill, highlight]}
          pointerEvents="none"
        >
          {/* A fixed, rounded-up width avoids clipping the gradient on Android. */}
          <SvgXml
            xml={glacier}
            width={Math.ceil(item + extra) + 1}
            height={buttonHeight}
            accessible={false}
          />
        </Animated.View>
        <View>
          <Icon name={icon} color={c.muted} size={iconSize} />
          <Animated.View style={[StyleSheet.absoluteFill, highlight]}>
            <Icon name={icon} color={ink} size={iconSize} />
          </Animated.View>
        </View>
        <Animated.View style={[styles.caption, caption]}>
          <AppText
            numberOfLines={1}
            adjustsFontSizeToFit
            maxFontSizeMultiplier={1.3}
            style={[
              styles.label,
              { maxWidth: Math.max(0, labelSpace - labelGap) },
            ]}
          >
            {label}
          </AppText>
        </Animated.View>
      </PlatformPressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  capsule: {
    position: 'absolute',
    top,
    left: 0,
    right: 0,
    height: capsuleHeight,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  button: {
    height: buttonHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  caption: { flexDirection: 'row', overflow: 'hidden', alignItems: 'center' },
  label: {
    color: ink,
    marginLeft: labelGap,
    fontSize: 13,
    fontWeight: '700',
    includeFontPadding: false,
  },
});
