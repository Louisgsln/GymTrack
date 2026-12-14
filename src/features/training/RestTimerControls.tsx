import * as RN from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { RestProgressArc } from './RestProgressArc';
import { restArcDrawing, type RestInterval } from './restProgress';

const platform = 'Platform' in RN ? RN.Platform?.OS : undefined;
const isWeb = platform === 'web';

export function restTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export type RestClock = {
  remaining: number;
  progress: number | RestInterval;
  locked: boolean;
  onAdjust: (delta: -15 | 15) => void;
  onSkip: () => void;
};

function RestRing({ progress }: Pick<RestClock, 'progress'>) {
  const c = useTheme();
  const size = 36;
  const stroke = 3;
  const center = size / 2;
  const radius = center - stroke / 2 - 1;
  const length = 2 * Math.PI * radius;
  const circle = {
    cx: center,
    cy: center,
    r: radius,
    strokeWidth: stroke,
    fill: 'none',
  };
  const arc = {
    ...circle,
    testID: 'rest-progress-arc',
    stroke: c.accent,
    strokeLinecap: 'round' as const,
    strokeDasharray: [length, length],
    rotation: -90,
    origin: `${center},${center}`,
  };
  return (
    <Svg width={size} height={size} accessible={false}>
      <Circle {...circle} stroke={c.border} />
      {typeof progress === 'number' ? (
        progress > 0 && (
          <Circle {...arc} {...restArcDrawing(length, progress)} />
        )
      ) : (
        <RestProgressArc
          key={progress.endMs}
          arc={arc}
          length={length}
          interval={progress}
        />
      )}
      <Path
        d="M18 10.5 V18 L23.5 21.5"
        stroke={c.accent}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function AdjustRest({ clock, delta }: { clock: RestClock; delta: -15 | 15 }) {
  const c = useTheme();
  const t = useTranslation();
  const label = t(delta < 0 ? 'minus15' : 'plus15');
  const atLimit = delta < 0 ? clock.remaining === 0 : clock.remaining >= 3600;
  const disabled = clock.locked || atLimit;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      // On web a pointer tap would blur the active set and commit its draft.
      onPointerDown={isWeb ? (event) => event.preventDefault() : undefined}
      onPress={() => clock.onAdjust(delta)}
      style={({ pressed }) => ({
        minWidth: 44,
        minHeight: 44,
        alignItems: 'center',
        justifyContent: 'center',
        flex: 1,
        borderRadius: 16,
        backgroundColor: c.soft,
        opacity: atLimit ? 0.4 : pressed ? 0.65 : 1,
      })}
    >
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[s.actionLabel, s.adjustLabel, { color: c.accent }]}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

function SkipRest({ clock }: { clock: RestClock }) {
  const t = useTranslation();
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('skip')}
      accessibilityState={{ disabled: clock.locked }}
      disabled={clock.locked}
      onPointerDown={isWeb ? (event) => event.preventDefault() : undefined}
      onPress={clock.onSkip}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 9,
        borderRadius: 16,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.primary,
        opacity: pressed ? 0.75 : 1,
        flex: 1.25,
        minWidth: 66,
      })}
    >
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[s.actionLabel, { color: c.onPrimary }]}
      >
        {t('skip')}
      </AppText>
    </Pressable>
  );
}

export function RestTimerBar({ clock }: { clock: RestClock }) {
  const c = useTheme();
  const t = useTranslation();
  const ended = clock.remaining === 0;
  const time = restTime(clock.remaining);
  return (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: c.background }}>
      <View testID="rest-timer-footer" style={s.footer}>
        <View
          testID="rest-timer-bar"
          style={{
            ...s.bar,
            backgroundColor: c.surface,
            borderColor: c.border,
          }}
        >
          <View
            testID="rest-countdown"
            accessible
            accessibilityRole="timer"
            accessibilityLabel={t('rest')}
            accessibilityValue={{
              text: ended ? t('restComplete') : `${t('rest')} · ${time}`,
            }}
            style={s.countdown}
          >
            {ended ? (
              <Icon name="check" size={24} color={c.success} />
            ) : (
              <RestRing progress={clock.progress} />
            )}
            <View style={{ flexShrink: 1 }}>
              <AppText
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.barCaption, { color: ended ? c.success : c.muted }]}
              >
                {t(ended ? 'restComplete' : 'rest')}
              </AppText>
              <AppText
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.barTime, { color: c.text }]}
              >
                {time}
              </AppText>
            </View>
          </View>
          <View style={s.barActions}>
            <AdjustRest clock={clock} delta={-15} />
            <AdjustRest clock={clock} delta={15} />
            <SkipRest clock={clock} />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  footer: {
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  bar: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    boxShadow: '0 4px 16px rgba(13, 57, 141, 0.1)',
    paddingLeft: 12,
    paddingRight: 9,
    paddingVertical: 8,
  },
  countdown: {
    flex: 1,
    minWidth: 0,
    gap: 8,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  barCaption: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  barTime: {
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.65,
  },
  barActions: {
    width: '58%',
    minWidth: 166,
    maxWidth: 216,
    gap: 6,
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionLabel: {
    width: '100%',
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
    fontSize: 14,
    fontWeight: '700',
    // Balance Manrope's side bearings on Android, especially for leading signs.
    paddingRight: platform === 'android' ? 1 : 0,
  },
  adjustLabel: {
    fontVariant: ['proportional-nums'],
    paddingRight: platform === 'android' ? 1.5 : 0,
  },
});
