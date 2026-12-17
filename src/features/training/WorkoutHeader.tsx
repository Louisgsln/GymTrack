import { memo, useMemo, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
import { fromKg } from './calculations';
import { ElapsedClock } from './ElapsedClock';

function Stat({
  children,
  label,
  first,
  description,
}: PropsWithChildren<{
  label: string;
  first?: boolean;
  description?: string;
}>) {
  const c = useTheme();
  return (
    <View
      style={[
        s.stat,
        !first && {
          borderLeftWidth: 1,
          borderLeftColor: c.border,
          paddingLeft: 9,
        },
      ]}
    >
      {children}
      <AppText
        accessibilityLabel={description}
        style={[s.caption, { color: c.muted }]}
      >
        {label}
      </AppText>
    </View>
  );
}

function SetProgress({
  completed,
  total,
}: {
  completed: number;
  total: number;
}) {
  const c = useTheme();
  const t = useTranslation();
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={t('completedSets')}
      accessibilityValue={{ min: 0, max: total, now: completed }}
      style={s.progress}
    >
      {total <= 32 ? (
        Array.from({ length: total }, (_, i) => (
          <View
            key={i}
            style={[
              s.segment,
              { flex: 1, backgroundColor: i < completed ? c.accent : c.border },
            ]}
          />
        ))
      ) : (
        <View style={[s.segment, { flex: 1, backgroundColor: c.border }]}>
          <View
            style={[
              s.segment,
              {
                width: `${(completed / total) * 100}%`,
                backgroundColor: c.accent,
              },
            ]}
          />
        </View>
      )}
    </View>
  );
}

export function WorkoutToolbar({
  blocked,
  savingSet = false,
  onMinimize,
  onFinish,
}: {
  blocked: boolean;
  savingSet?: boolean;
  onMinimize: () => void;
  onFinish?: () => void;
}) {
  const c = useTheme();
  const t = useTranslation();
  const fr = usePreferences((s) => s.locale === 'fr');
  return (
    <View style={s.toolbar}>
      <View
        pointerEvents="none"
        accessible={false}
        importantForAccessibility="no"
        style={[s.grabber, { backgroundColor: c.muted }]}
      />
      <View style={s.row}>
        <Pressable
          testID="workout-minimize"
          accessibilityRole="button"
          accessibilityLabel={fr ? 'Réduire la séance' : 'Minimize workout'}
          onPress={onMinimize}
          disabled={false}
          style={({ pressed }) => [
            s.action,
            { flexShrink: 1, opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <Icon name="chevron-down" size={21} color={c.text} />
          <AppText
            style={{
              flexShrink: 1,
              fontWeight: '600',
              fontSize: 14,
              color: c.text,
            }}
          >
            {fr ? 'Séance en cours' : 'Workout in progress'}
          </AppText>
        </Pressable>
        {onFinish && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('finish')}
            accessibilityState={{ disabled: blocked }}
            onPress={onFinish}
            disabled={blocked}
            style={({ pressed }) => [
              s.action,
              { opacity: blocked && !savingSet ? 0.45 : pressed ? 0.65 : 1 },
            ]}
          >
            <AppText
              style={{ fontWeight: '800', fontSize: 15, color: c.accent }}
            >
              {t('finishShort')}
            </AppText>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const WorkoutHeaderGlow = memo(function WorkoutHeaderGlow({
  primary,
}: {
  primary: string;
}) {
  const xml = useMemo(
    () => `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
            <defs><radialGradient id="session" cx="83%" cy="47%" r="52%">
              <stop stop-color="${primary}" stop-opacity="0.28" />
              <stop offset="1" stop-color="${primary}" stop-opacity="0" />
            </radialGradient></defs>
            <rect width="100%" height="100%" fill="url(#session)" />
          </svg>`,
    [primary],
  );
  return (
    <View pointerEvents="none" style={s.glow}>
      <SvgXml accessible={false} width="100%" height="100%" xml={xml} />
    </View>
  );
});

export function WorkoutHeader({
  workout,
  completed,
  total,
  volumeKg,
  optionsLabel,
  onOptions,
}: {
  workout: Workout;
  completed: number;
  total: number;
  volumeKg: number;
  optionsLabel: string;
  onOptions: () => void;
}) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const unit = usePreferences((s) => s.weightUnit);
  return (
    <View style={s.header}>
      <WorkoutHeaderGlow primary={c.primary} />
      <View style={s.row}>
        <AppText
          accessibilityRole="header"
          testID="active-workout-title"
          style={[s.title, { color: c.text }]}
        >
          {workout.title}
        </AppText>
        <IconButton
          name="ellipsis"
          color={c.accent}
          label={optionsLabel}
          onPress={onOptions}
        />
      </View>
      <View style={s.stats}>
        <Stat first label={t('elapsed')}>
          <ElapsedClock
            startedAt={workout.startedAt}
            style={[s.metric, { color: c.text }]}
          />
        </Stat>
        {total > 0 && (
          <>
            <Stat label={t('completedSets')}>
              <AppText
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[s.metric, { color: c.text }]}
              >
                {completed}
                <AppText style={[s.unit, { color: c.muted }]}>
                  {' '}
                  / {total}
                </AppText>
              </AppText>
            </Stat>
            <Stat label="Volume" description={t('volume')}>
              <AppText
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[s.metric, { color: c.text }]}
              >
                {volumeKg > 0
                  ? fromKg(volumeKg, unit).toLocaleString(locale, {
                      maximumFractionDigits: 1,
                    })
                  : '—'}
                {volumeKg > 0 && (
                  <AppText style={[s.unit, { color: c.muted }]}>
                    {' '}
                    {unit}
                  </AppText>
                )}
              </AppText>
            </Stat>
          </>
        )}
      </View>
      {total > 0 && <SetProgress completed={completed} total={total} />}
    </View>
  );
}

const s = StyleSheet.create({
  toolbar: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 21,
  },
  grabber: {
    alignSelf: 'center',
    width: 34,
    height: 4,
    marginVertical: 7,
    borderRadius: 2,
    opacity: 0.4,
  },
  header: { gap: 13, paddingHorizontal: 3 },
  glow: { position: 'absolute', top: -18, left: -18, right: -18, bottom: -8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  action: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  title: {
    flex: 1,
    fontSize: 33,
    fontWeight: '800',
    letterSpacing: -1.55,
    lineHeight: 40,
  },
  stats: { flexDirection: 'row', alignItems: 'flex-start', gap: 5 },
  stat: { flexGrow: 1, flexShrink: 1, flexBasis: 90, gap: 4, minWidth: 0 },
  metric: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    letterSpacing: -0.8,
    fontVariant: ['tabular-nums'],
  },
  unit: { fontSize: 16, fontWeight: '600', letterSpacing: -0.25 },
  caption: { fontSize: 12, fontWeight: '600', letterSpacing: -0.2 },
  progress: { flexDirection: 'row', gap: 4, marginBottom: 6 },
  segment: { height: 6, borderRadius: 4 },
});
