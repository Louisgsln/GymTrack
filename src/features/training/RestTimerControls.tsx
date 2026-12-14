import * as RN from 'react-native';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { RestBarGlass } from './RestBarGlass';
import { RestProgressArc } from './RestProgressArc';
import { restArcDrawing, type RestInterval } from './restProgress';
import { quickRestPresets } from '../../services/restTimer';

const isWeb = 'Platform' in RN && RN.Platform?.OS === 'web';

export function restTime(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export type RestClock = {
  active: boolean;
  remaining: number;
  defaultSeconds: number;
  progress: number | RestInterval;
  duration: string;
  locked: boolean;
  canStart: boolean;
  onAdjust: (delta: -15 | 15) => void;
  onSkip: () => void;
  onStart: () => void;
  onSelectPreset: (seconds: number) => void;
};

function RestRing({ progress }: Pick<RestClock, 'progress'>) {
  const c = useTheme();
  const size = 36;
  const stroke = 2.5;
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
    stroke: c.onPrimary,
    strokeLinecap: 'round' as const,
    strokeDasharray: [length, length],
    rotation: -90,
    origin: `${center},${center}`,
  };
  return (
    <Svg width={size} height={size} accessible={false}>
      <Circle {...circle} stroke="#FFFFFF45" />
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
        stroke={c.onPrimary}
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
        opacity: atLimit ? 0.4 : pressed ? 0.65 : 1,
      })}
    >
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{
          color: c.onPrimary,
          fontSize: 14,
          fontWeight: '700',
        }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

function RestAction({ clock }: { clock: RestClock }) {
  const t = useTranslation();
  const skip = clock.active;
  const unavailable = !skip && !clock.canStart;
  const disabled = clock.locked || unavailable;
  const color = '#103BBC';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(skip ? 'skip' : 'startRest')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={skip ? clock.onSkip : clock.onStart}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: skip ? 8 : 18,
        borderRadius: 16,
        flexDirection: 'row',
        gap: 7,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F3FAFF',
        opacity: unavailable ? 0.45 : pressed ? 0.75 : 1,
        ...(skip && { flex: 0.72, minWidth: 66 }),
      })}
    >
      {!skip && <Icon name="play" color={color} size={15} filled />}
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ flexShrink: 1, fontSize: 14, fontWeight: '700', color }}
      >
        {t(skip ? 'skip' : 'restStart')}
      </AppText>
    </Pressable>
  );
}

export function RestTimerBar({ clock }: { clock: RestClock }) {
  const c = useTheme();
  const t = useTranslation();
  const ended = clock.active && clock.remaining === 0;
  const time = clock.active ? restTime(clock.remaining) : clock.duration;
  const presetsDisabled = clock.locked || !clock.canStart;
  return (
    <SafeAreaView edges={['bottom']} style={{ backgroundColor: c.background }}>
      <View testID="rest-timer-footer" style={s.footer}>
        <View testID="rest-timer-presets" style={s.presets}>
          {quickRestPresets.map((preset) => {
            const selected = clock.defaultSeconds === preset;
            return (
              <Pressable
                key={preset}
                testID={`rest-preset-${preset}`}
                accessibilityRole="button"
                accessibilityLabel={`${t('restPreset')} ${preset}s`}
                accessibilityState={{ selected, disabled: presetsDisabled }}
                disabled={presetsDisabled}
                onPointerDown={
                  isWeb ? (event) => event.preventDefault() : undefined
                }
                onPress={() => clock.onSelectPreset(preset)}
                style={({ pressed }) => ({
                  ...s.presetPill,
                  backgroundColor: selected ? c.primary : c.surface,
                  borderColor: selected ? c.primary : c.border,
                  opacity: presetsDisabled ? 0.45 : pressed ? 0.72 : 1,
                })}
              >
                <AppText
                  numberOfLines={1}
                  style={[
                    s.presetText,
                    { color: selected ? c.onPrimary : c.text },
                  ]}
                >
                  {preset}s
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <View
          testID="rest-timer-bar"
          style={{
            ...s.bar,
            backgroundColor: c.primary,
          }}
        >
          <RestBarGlass />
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
            {!ended && <RestRing progress={clock.progress} />}
            <View style={{ flexShrink: 1 }}>
              <AppText
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.barCaption, { color: c.onPrimary }]}
              >
                {t(ended ? 'restComplete' : 'rest')}
              </AppText>
              <AppText
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.barTime, { color: c.onPrimary }]}
              >
                {time}
              </AppText>
            </View>
          </View>
          {clock.active ? (
            <View style={s.barActions}>
              <View style={s.stepper}>
                <AdjustRest clock={clock} delta={-15} />
                <View
                  style={{
                    width: 1,
                    height: 18,
                    backgroundColor: '#FFFFFF60',
                  }}
                />
                <AdjustRest clock={clock} delta={15} />
              </View>
              <RestAction clock={clock} />
            </View>
          ) : (
            <RestAction clock={clock} />
          )}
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
    paddingHorizontal: 15,
    paddingVertical: 8,
    gap: 6,
  },
  presets: {
    flexDirection: 'row',
    gap: 6,
  },
  presetPill: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  presetText: {
    fontSize: 13,
    fontWeight: '700',
  },
  // The workout viewport must not move when the timer starts or expires.
  bar: {
    height: 60,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#507FFE',
    paddingLeft: 11,
    paddingRight: 7,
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
    fontSize: 21,
    lineHeight: 25,
    fontWeight: '800',
    letterSpacing: -0.65,
  },
  barActions: {
    width: '59%',
    maxWidth: 205,
    gap: 7,
    flexDirection: 'row',
    alignItems: 'center',
  },
  stepper: {
    backgroundColor: '#051D924D',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E4FCFF59',
    flex: 1,
    minWidth: 89,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 16,
  },
});
