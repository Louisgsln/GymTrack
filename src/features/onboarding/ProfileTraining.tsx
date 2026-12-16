import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tOnboarding } from '../../i18n/onboarding';
import { inset, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  liftingExperienceValues,
  type LiftingExperience,
} from '../../types/authSync';

export function ProfileExperience({
  locale,
  value,
  disabled,
  onSelect,
}: {
  locale: 'fr' | 'en';
  value?: LiftingExperience;
  disabled: boolean;
  onSelect(level: LiftingExperience): void;
}) {
  const c = useTheme();
  return (
    <View style={s.options}>
      {liftingExperienceValues.map((level, index) => {
        const selected = value === level;
        const label = tOnboarding(locale, `onboarding.experience.${level}`);
        const hint = tOnboarding(
          locale,
          `onboarding.sport.experienceHint.${level}`,
        );
        return (
          <Pressable
            key={level}
            testID={`onboarding-experience-${level}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityHint={hint}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onSelect(level)}
            style={({ pressed }) => [
              s.row,
              {
                ...inset(c),
                borderWidth: 1,
                borderColor: c.edge,
                ...(selected && selectedSurface(c)),
                opacity: disabled ? 0.55 : pressed ? 0.75 : 1,
              },
            ]}
          >
            <View style={s.bars}>
              {[10, 16, 22].map((height, bar) => (
                <View
                  key={height}
                  style={[
                    s.bar,
                    {
                      height,
                      backgroundColor: c.accent,
                      opacity: bar <= index ? 1 : selected ? 0.36 : 0.19,
                    },
                  ]}
                />
              ))}
            </View>
            <View style={s.copy}>
              <Text style={[s.label, { color: selected ? c.accent : c.text }]}>
                {label}
              </Text>
              <Text style={[s.hint, { color: c.muted }]}>{hint}</Text>
            </View>
            {selected && (
              <View style={[s.check, { backgroundColor: c.primary }]}>
                <Icon name="check" color={c.onPrimary} size={15} />
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  options: { gap: 8 },
  row: {
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    minHeight: 65,
    paddingHorizontal: 16,
    paddingVertical: 11,
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { width: 5, borderRadius: 3 },
  copy: { flex: 1, gap: 2 },
  label: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  hint: { fontSize: 13, lineHeight: 18 },
  check: {
    width: 21,
    height: 21,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
