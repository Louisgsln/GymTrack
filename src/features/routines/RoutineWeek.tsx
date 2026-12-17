import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import { sessionCount } from '../history/dates';
import { SessionDots } from '../programs/SessionDots';
import { PlanningIcon } from './PlanningLink';

type Day = { name: string; strength: number; runs: number; today: boolean };

export function RoutineWeek({
  week,
  onPress,
}: {
  week: Day[];
  onPress(): void;
}) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const hint = tMineral(locale, 'mineral.train.programsHint');
  const days = week.filter((day) => day.strength + day.runs > 0);
  const total = days.reduce((sum, day) => sum + day.strength + day.runs, 0);
  const count = sessionCount(total, locale);
  return (
    <Pressable
      testID="routine-week"
      accessibilityRole="button"
      accessibilityLabel={t('programs')}
      accessibilityHint={total ? count + '. ' + hint : hint}
      accessibilityValue={
        total ? { text: days.map((day) => day.name).join(', ') } : undefined
      }
      onPress={onPress}
      style={({ pressed }) => [panel(c), s.card, pressed && { opacity: 0.78 }]}
    >
      <View style={s.heading}>
        <PlanningIcon program width={29} />
        <View style={s.text}>
          <AppText
            style={[s.title, { color: c.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {t('programs')}
          </AppText>
          {!total && (
            <AppText style={[s.hint, { color: c.muted }]}>{hint}</AppText>
          )}
        </View>
        {total > 0 && (
          <AppText
            style={[s.count, { color: c.accent }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {count}
          </AppText>
        )}
        <Icon name="chevron-right" color={c.muted} size={18} />
      </View>
      {total > 0 && (
        <View style={s.week}>
          {week.map(({ name, strength, runs, today }) => {
            const planned = strength + runs > 0;
            return (
              <View
                key={name}
                style={[
                  s.day,
                  {
                    backgroundColor: today
                      ? c.primary
                      : planned
                        ? c.raised
                        : 'transparent',
                  },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[
                    s.label,
                    { color: today ? c.onPrimary : planned ? c.text : c.muted },
                  ]}
                >
                  {name}
                </AppText>
                <SessionDots strength={strength} runs={runs} selected={today} />
              </View>
            );
          })}
        </View>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { paddingVertical: 12, paddingHorizontal: 13, gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontWeight: '800', fontSize: 18, letterSpacing: -0.55 },
  count: { fontWeight: '700', fontSize: 13, maxWidth: '36%' },
  hint: { fontSize: 13, lineHeight: 17, fontWeight: '500' },
  week: { flexDirection: 'row', gap: 4 },
  day: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  label: { fontWeight: '700', fontSize: 12, letterSpacing: -0.2 },
});
