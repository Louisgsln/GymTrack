import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tOnboarding } from '../../i18n/onboarding';
import { radius } from '../../theme/radius';
import { iconTile, inset, selectedSurface } from '../../theme/surfaces';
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
            <View
              style={[
                iconTile(c, 42),
                {
                  borderRadius: 13,
                  ...(selected && {
                    backgroundColor: c.primary + '22',
                    borderColor: c.accent,
                  }),
                },
              ]}
            >
              <View style={s.bars}>
                {[9, 14, 19].map((height, bar) => (
                  <View
                    key={height}
                    style={[
                      s.bar,
                      {
                        height,
                        backgroundColor: selected ? c.accent : c.muted,
                        opacity: bar <= index ? 1 : 0.22,
                      },
                    ]}
                  />
                ))}
              </View>
            </View>
            <View style={s.copy}>
              <Text style={[s.label, { color: selected ? c.accent : c.text }]}>
                {label}
              </Text>
              <Text style={[s.hint, { color: c.muted }]}>{hint}</Text>
            </View>
            {selected && (
              <View style={[s.check, { backgroundColor: c.primary }]}>
                <Icon name="check" color={c.onPrimary} size={13} />
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  options: { gap: 9 },
  row: {
    overflow: 'hidden',
    borderRadius: radius.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  bar: { width: 4, borderRadius: 2 },
  copy: { flex: 1, gap: 2 },
  label: { fontSize: 16, fontWeight: '800', letterSpacing: -0.3 },
  hint: { fontSize: 13, lineHeight: 18 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
