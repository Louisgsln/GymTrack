import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import type { RoutineSummary } from '../../repositories/routines';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { Exercise, Routine } from '../../types/entities';
import { ExercisePhoto } from '../training/ExercisePhoto';
import { PlannerArt } from './PlannerArt';

function summaryText(summary: RoutineSummary, fr: boolean) {
  const count = summary.exerciseIds.length;
  const sets = summary.setCount;
  if (!count) return fr ? 'Ajouter des exercices' : 'Add exercises';
  return fr
    ? `${count} exercice${count > 1 ? 's' : ''} · ${sets} série${sets > 1 ? 's' : ''}`
    : `${count} exercise${count === 1 ? '' : 's'} · ${sets} set${sets === 1 ? '' : 's'}`;
}

function formatEstimate(seconds: number, french: boolean) {
  const minutes = Math.round(seconds / 60);
  if (Math.round(seconds) < 60) return `${Math.max(1, Math.round(seconds))} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (minutes % 60 === 0) return `${hours} h`;
  const remainder = String(minutes % 60).padStart(2, '0');
  return french ? `${hours} h ${remainder}` : `${hours}h ${remainder}m`;
}

export function RoutineCard({
  routine,
  compact,
  summary,
  cover,
  days,
  pending,
  canStart,
  onEdit,
  onOptions,
  onStart,
}: {
  routine: Routine;
  compact: boolean;
  summary?: RoutineSummary;
  cover?: Exercise;
  days?: string;
  pending: boolean;
  canStart: boolean;
  onEdit(): void;
  onOptions(): void;
  onStart(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const french = usePreferences((s) => s.locale) === 'fr';
  const empty = summary?.exerciseIds.length === 0;
  const size = compact ? 50 : 60;
  const caption = summary && summaryText(summary, french);
  const duration = summary?.estimatedSeconds
    ? formatEstimate(summary.estimatedSeconds, french)
    : undefined;
  const estimate =
    duration &&
    (french ? `Durée estimée ${duration}` : `Estimated time ${duration}`);
  const disabled = pending || (!empty && !canStart);
  return (
    <View
      testID={`routine-card-${routine.id}`}
      style={[s.card, { backgroundColor: c.surface }]}
    >
      <Pressable
        accessibilityLabel={t('editRoutine')}
        accessibilityValue={{
          text: [routine.name, caption, estimate, days, routine.notes]
            .filter(Boolean)
            .join(' · '),
        }}
        accessibilityRole="button"
        accessibilityState={{ disabled: pending }}
        disabled={pending}
        onPress={onEdit}
        style={({ pressed }) => [
          s.open,
          compact && s.narrow,
          pressed && { opacity: 0.65 },
        ]}
      >
        {cover ? (
          <ExercisePhoto exercise={cover} size={size} showBadge={false} />
        ) : (
          <View
            style={[
              s.placeholder,
              { backgroundColor: c.soft, width: size * 1.14, height: size },
            ]}
          >
            {empty ? (
              <PlannerArt size={size} />
            ) : (
              <Icon name="dumbbell" color={c.accent} size={23} />
            )}
          </View>
        )}
        <View style={s.details}>
          <AppText
            style={[s.title, { color: c.text }, compact && s.narrowTitle]}
            numberOfLines={2}
          >
            {routine.name}
          </AppText>
          {!!caption && (
            <AppText style={[s.caption, { color: empty ? c.accent : c.muted }]}>
              {caption}
            </AppText>
          )}
          {(!!duration || !!days) && (
            <View style={s.meta}>
              {!!duration && (
                <View style={s.detail}>
                  <Icon name="timer" size={14} color={c.accent} />
                  <AppText
                    style={[s.value, { color: c.accent }]}
                  >{`≈ ${duration}`}</AppText>
                </View>
              )}
              {!!days && (
                <View style={s.detail}>
                  <Icon name="calendar-days" size={14} color={c.accent} />
                  <AppText style={[s.value, { color: c.accent }]}>
                    {days}
                  </AppText>
                </View>
              )}
            </View>
          )}
          {!!routine.notes.trim() && (
            <AppText numberOfLines={2} style={[s.caption, { color: c.muted }]}>
              {routine.notes}
            </AppText>
          )}
        </View>
      </Pressable>
      <View style={compact ? s.vertical : s.horizontal}>
        <IconButton
          name="ellipsis"
          color={c.muted}
          label={`${t('routineActions')} · ${routine.name}`}
          disabled={pending}
          onPress={onOptions}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={empty ? t('addExercise') : t('startRoutine')}
          accessibilityValue={{ text: routine.name }}
          accessibilityState={{ disabled }}
          disabled={disabled}
          onPress={empty ? onEdit : onStart}
          style={({ pressed }) => [
            s.play,
            {
              backgroundColor: empty ? c.soft : c.primary,
              opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
            },
          ]}
        >
          <Icon
            name={empty ? 'plus' : 'play'}
            size={empty ? 21 : 18}
            color={empty ? c.accent : c.onPrimary}
            filled={!empty}
          />
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 13,
    borderRadius: 22,
  },
  open: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingLeft: 13,
    gap: 12,
  },
  narrow: { paddingLeft: 11, paddingRight: 5, gap: 10 },
  narrowTitle: { fontSize: 17, lineHeight: 21 },
  vertical: { paddingBottom: 8 },
  horizontal: { flexDirection: 'row' },
  details: { flex: 1, gap: 4 },
  title: {
    fontWeight: '800',
    fontSize: 18,
    lineHeight: 23,
    letterSpacing: -0.55,
  },
  caption: { fontWeight: '500', fontSize: 13, lineHeight: 18 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 4 },
  detail: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  value: { flexShrink: 1, fontSize: 13, fontWeight: '700', lineHeight: 17 },
  placeholder: {
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  play: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
