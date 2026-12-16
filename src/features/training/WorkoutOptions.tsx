import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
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
      <View style={[s.tools, inset(c)]}>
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
            <Icon name="sets" color={c.accent} size={21} />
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
              <View
                style={[s.thumb, guided && { backgroundColor: c.onPrimary }]}
              />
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

export function WorkoutEndActions({
  pending,
  finishingBlocked,
  onDiscard,
  onFinish,
}: {
  pending: boolean;
  finishingBlocked: boolean;
  onDiscard(): void;
  onFinish(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  return (
    <View style={s.endActions}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('discard')}
        accessibilityState={{ disabled: pending }}
        disabled={pending}
        onPress={onDiscard}
        style={({ pressed }) => [
          s.endButton,
          {
            backgroundColor: c.danger + '12',
            opacity: pending ? 0.45 : pressed ? 0.65 : 1,
          },
        ]}
      >
        <Icon name="trash" color={c.danger} size={18} />
        <AppText style={[s.label, s.endText, { color: c.danger }]}>
          {t('discard')}
        </AppText>
      </Pressable>
      <Pressable
        testID="workout-options-finish"
        accessibilityRole="button"
        accessibilityLabel={t('finish')}
        accessibilityState={{ disabled: finishingBlocked }}
        disabled={finishingBlocked}
        onPress={onFinish}
        style={({ pressed }) => [
          s.endButton,
          {
            backgroundColor: c.primary,
            opacity: finishingBlocked ? 0.45 : pressed ? 0.7 : 1,
          },
        ]}
      >
        <Icon name="check" color={c.onPrimary} size={19} />
        <AppText style={[s.label, s.endText, { color: c.onPrimary }]}>
          {t('finishShort')}
        </AppText>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  tools: { paddingHorizontal: 14 },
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
  endActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 6,
  },
  endText: { flexShrink: 1, textAlign: 'center' },
  endButton: {
    flexGrow: 1,
    flexBasis: 135,
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: 8,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
});
