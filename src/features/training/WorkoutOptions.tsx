import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';

export function WorkoutOptions({
  guided,
  onGuide,
  organizer,
  blocked,
  pending,
}: {
  guided: boolean;
  onGuide?: () => void;
  organizer?: ReactNode;
  blocked: boolean;
  pending: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const [expanded, setExpanded] = useState(false);
  if (!onGuide && !organizer) return null;
  return (
    <>
      <View style={[s.tools, { backgroundColor: c.raised }]}>
        {onGuide && (
          <Pressable
            accessibilityRole="switch"
            accessibilityLabel={t(guided ? 'showAllSets' : 'followCircuit')}
            accessibilityState={{ checked: guided, disabled: blocked }}
            aria-checked={guided}
            disabled={blocked}
            onPress={onGuide}
            style={({ pressed }) => [
              s.action,
              { opacity: blocked ? 0.45 : pressed ? 0.65 : 1 },
            ]}
          >
            <Icon name="layers" color={c.accent} size={21} />
            <View style={s.content}>
              <AppText style={[s.label, { color: c.text }]}>
                {t('guidedMode')}
              </AppText>
              <AppText style={[s.detail, { color: c.muted }]}>
                {t('guidedDetail')}
              </AppText>
            </View>
            <View
              style={[
                s.track,
                {
                  backgroundColor: guided ? c.primary : c.muted + '70',
                  alignItems: guided ? 'flex-end' : 'flex-start',
                },
              ]}
            >
              <View style={s.thumb} />
            </View>
          </Pressable>
        )}
        {!!organizer && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('organizeExercises')}
            accessibilityState={{ expanded, disabled: pending }}
            disabled={pending}
            onPress={() => setExpanded((value) => !value)}
            style={({ pressed }) => [
              s.action,
              onGuide && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: c.border,
              },
              { opacity: pending ? 0.45 : pressed ? 0.65 : 1 },
            ]}
          >
            <Icon name="grip-lines" color={c.accent} size={21} />
            <AppText style={[s.content, s.label, { color: c.text }]}>
              {t('organizeExercises')}
            </AppText>
            <Icon
              name={expanded ? 'chevron-down' : 'chevron-right'}
              color={c.muted}
              size={18}
            />
          </Pressable>
        )}
      </View>
      {expanded && organizer}
    </>
  );
}

export function DiscardWorkout({
  disabled,
  onPress,
}: {
  disabled: boolean;
  onPress: () => void;
}) {
  const t = useTranslation();
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('discard')}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.discard,
        { opacity: disabled ? 0.45 : pressed ? 0.6 : 1 },
      ]}
    >
      <Icon name="trash" color={c.danger} size={18} />
      <AppText style={[s.label, { color: c.danger }]}>
        {t('discardWorkoutLabel')}
      </AppText>
    </Pressable>
  );
}

const s = StyleSheet.create({
  tools: { borderRadius: 22, paddingHorizontal: 16 },
  action: {
    minHeight: 56,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    paddingVertical: 13,
  },
  content: { flex: 1, minWidth: 0, gap: 3 },
  label: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  detail: { fontSize: 13, lineHeight: 18 },
  track: { width: 46, height: 28, borderRadius: 14, padding: 3 },
  thumb: { backgroundColor: 'white', width: 22, height: 22, borderRadius: 11 },
  discard: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
