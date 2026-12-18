import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tOnboarding } from '../../i18n/onboarding';
import { radius } from '../../theme/radius';
import { iconTile, inset, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  activityLevelValues,
  fitnessGoalValues,
  type ActivityLevel,
  type FitnessGoal,
} from '../../types/authSync';
import { goalSymbols } from './ProfileControls';

type PickerProps<T> = {
  locale: 'fr' | 'en';
  value?: T;
  disabled: boolean;
  onSelect(value: T): void;
};

export function ProfileGoals({
  locale,
  value,
  disabled,
  onSelect,
}: PickerProps<FitnessGoal>) {
  const c = useTheme();
  const { width, fontScale } = useWindowDimensions();
  const available = (Math.min(width, 650) - 40) / fontScale;
  const columns = available >= 300 ? 3 : available >= 230 ? 2 : 1;
  return (
    <View style={s.grid}>
      {fitnessGoalValues.map((goal) => {
        const selected = value === goal;
        const label = tOnboarding(locale, `onboarding.goal.${goal}`);
        const short =
          goal === 'FAT_LOSS' ||
          goal === 'MUSCLE_GAIN' ||
          goal === 'RECOMPOSITION'
            ? tOnboarding(locale, `onboarding.sport.goalShort.${goal}`)
            : label;
        return (
          <Pressable
            key={goal}
            testID={`onboarding-goal-${goal}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onSelect(goal)}
            style={({ pressed }) => [
              s.goal,
              {
                flexBasis:
                  columns === 3 ? '30%' : columns === 2 ? '46%' : '100%',
                ...inset(c),
                borderWidth: 1,
                borderColor: c.edge,
                ...(selected && selectedSurface(c)),
                opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
              },
            ]}
          >
            {selected && (
              <View style={[s.check, { backgroundColor: c.primary }]}>
                <Icon name="check" size={11} color={c.onPrimary} />
              </View>
            )}
            <View
              style={[
                iconTile(c, 38),
                {
                  borderRadius: 12,
                  ...(selected && {
                    backgroundColor: c.primary + '22',
                    borderColor: c.accent,
                  }),
                },
              ]}
            >
              <Icon
                name={goalSymbols[goal]}
                size={19}
                color={selected ? c.accent : c.muted}
              />
            </View>
            <Text
              style={[s.goalLabel, { color: selected ? c.accent : c.text }]}
              adjustsFontSizeToFit={columns === 3}
              minimumFontScale={0.84}
              numberOfLines={columns === 3 ? 1 : undefined}
            >
              {short}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProfileActivity({
  locale,
  value,
  disabled,
  onSelect,
}: PickerProps<ActivityLevel>) {
  const c = useTheme();
  const selectedIndex = value ? activityLevelValues.indexOf(value) : -1;
  return (
    <View style={s.activity}>
      <View style={s.scale}>
        <View
          pointerEvents="none"
          style={[s.track, { backgroundColor: c.border }]}
        >
          {selectedIndex > 0 && (
            <View
              style={{
                backgroundColor: c.accent,
                height: '100%',
                borderRadius: 2,
                width: `${(selectedIndex / (activityLevelValues.length - 1)) * 100}%`,
              }}
            />
          )}
        </View>
        {activityLevelValues.map((level, index) => {
          const selected = level === value;
          const active = index < selectedIndex;
          return (
            <Pressable
              key={level}
              testID={`onboarding-activity-${level}`}
              accessibilityRole="button"
              accessibilityLabel={tOnboarding(
                locale,
                `onboarding.activity.${level}`,
              )}
              accessibilityHint={tOnboarding(
                locale,
                `onboarding.sport.activityHint.${level}`,
              )}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => onSelect(level)}
              style={({ pressed }) => [
                s.step,
                { opacity: disabled ? 0.55 : pressed ? 0.72 : 1 },
              ]}
            >
              <View
                style={[
                  s.disc,
                  {
                    backgroundColor: selected
                      ? c.primary
                      : active
                        ? c.selected
                        : c.raised,
                    borderColor: selected ? c.soft : active ? c.accent : c.edge,
                    borderWidth: selected ? 4 : 1,
                  },
                  selected && s.activeDisc,
                ]}
              >
                <Text
                  maxFontSizeMultiplier={1.35}
                  style={[
                    s.level,
                    {
                      color: selected
                        ? c.onPrimary
                        : active
                          ? c.accent
                          : c.muted,
                    },
                  ]}
                >
                  {index + 1}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={s.endpoints}>
        {(['SEDENTARY', 'VERY_ACTIVE'] as const).map((level) => (
          <Pressable
            key={level}
            accessible={false}
            disabled={disabled}
            hitSlop={5}
            onPress={() => onSelect(level)}
            style={{ flexShrink: 1 }}
          >
            <Text style={[s.endpoint, { color: c.muted }]}>
              {tOnboarding(locale, `onboarding.activity.${level}`)}
            </Text>
          </Pressable>
        ))}
      </View>

      <View
        style={[
          s.description,
          inset(c),
          { borderColor: c.edge, borderWidth: 1 },
        ]}
        accessibilityLiveRegion="polite"
        accessible
      >
        <View style={[iconTile(c, 40), { borderRadius: 12 }]}>
          <Icon name="activity" size={20} color={c.accent} />
        </View>
        <View style={s.descriptionText}>
          {value && (
            <Text style={[s.selectedLevel, { color: c.accent }]}>
              {tOnboarding(locale, `onboarding.activity.${value}`)}
            </Text>
          )}
          <Text style={[s.hint, { color: c.muted }]}>
            {tOnboarding(
              locale,
              `onboarding.sport.activityHint.${value ?? 'pick'}`,
            )}
          </Text>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  goal: {
    flexGrow: 1,
    minWidth: 0,
    overflow: 'hidden',
    borderRadius: radius.lg,
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    paddingHorizontal: 6,
    gap: 9,
  },
  goalLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.25,
    textAlign: 'center',
  },
  check: {
    position: 'absolute',
    top: 7,
    right: 7,
    borderRadius: 9,
    width: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activity: { gap: 4 },
  scale: { flexDirection: 'row', alignItems: 'center' },
  step: {
    flex: 1,
    minHeight: 50,
    justifyContent: 'center',
    alignItems: 'center',
  },
  track: {
    position: 'absolute',
    left: '10%',
    right: '10%',
    height: 4,
    borderRadius: 2,
  },
  disc: {
    width: 34,
    height: 34,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDisc: {
    width: 44,
    height: 44,
  },
  level: { fontSize: 15, fontWeight: '800' },
  endpoints: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  endpoint: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  description: {
    minHeight: 78,
    marginTop: 8,
    padding: 13,
    borderRadius: radius.lg,
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  descriptionText: { flex: 1, gap: 2 },
  selectedLevel: { fontSize: 15, fontWeight: '800', letterSpacing: -0.25 },
  hint: { fontSize: 13, lineHeight: 18 },
});
